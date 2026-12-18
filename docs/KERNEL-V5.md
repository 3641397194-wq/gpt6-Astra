# ColdCoffee Native Kernel v6.1

ColdCoffee Native Kernel v6.1.0 is a self-developed, zero-external-dependency, multi-protocol streaming AI runtime kernel written in pure Node.js standard library modules (`node:http`, `node:https`, `node:net`, `node:tls`, `node:crypto`, `node:events`, `node:url`, `node:string_decoder`).

It binds strictly to `127.0.0.1` loopback by default, proxies OpenAI Responses (`/v1/responses`), OpenAI Chat Completions (`/v1/chat/completions`), Anthropic Messages (`/v1/messages`), Gemini (`/v1beta/models/*`), and RFC 6455 WebSocket Realtime sessions (`/v1/realtime`, `/v1/live/sessions`, `BidiGenerateContent`, `/v1/realtime/grok` with hard CSWSH `403` protection) across cloud and loopback-discovered local inference engines (Ollama / LM Studio / llama-server / vLLM / MLX-LM with automatic `num_ctx` compaction clamp), exposes a composable 4-stage Middleware/Plugin Hook SDK (`middleware-pipeline.js`), ships an offline Golden-Cassette Replay & Eval CLI (`desktop/scripts/kernel-replay-cli.cjs`, paired with one-click `[SAVE AS CASSETTE]` export), validates resilience via an opt-in 8-vector loopback Chaos-Sim Engine (`chaos-engine.js`) and `1,800+` seeded property/fuzz assertions, enforces opt-in session cost/token budget ceilings and outbound secret/PII egress DLP, records scrubbed `transformDiff` and supports Two-Session Waterfall Diff (`PIN A` / `COMPARE B`), exports W3C OTLP/HTTP JSON GenAI traces, minifies MCP tool schemas, guards streaming thinking budgets, coalesces deterministic requests with 0ms LRU memoization, normalizes multimodal payloads in O(1), tunes SLO budgets via Gradient2, heals refusals/truncations/loops/schema drift transparently, and scrubs all secrets and host paths before telemetry leaves the kernel.

## Evolution Overview (v5.0 -> v6.1.0 · 11-Milestone Architecture)

| Version | Core Runtime Capabilities |
| --- | --- |
| `v5.0.0` | Loopback multi-protocol proxy (`/v1/responses`, `/v1/chat/completions`, `/v1/messages`), 3-state EWMA circuit breaker, zero-delay SSE wire tap, secret scrubber, ColdCoffee Relay linkage (`ColdCoffeeRelayLink`). |
| `v5.1.0` | Pre-first-token smart buffer (`bufferChars`/`bufferMaxMs`), bilingual EN/ZH response anomaly detection with strict false-positive guards, 3-stage transparent self-heal (neutral engineering reframe -> bidirectional `/v1/responses` <-> `/v1/chat/completions` fallback -> route failover), live `/v1/kernel/telemetry` and `/kernel/self-heal`, 60-slot `throughputHistory` + P50/P95 TTFT rings. |
| `v5.2.0` | Declarative `model-capabilities.js` normalizer (Claude 5.x non-default `temperature` strip + adaptive thinking + latest-4 `cache_control` clamp; GPT-6.x/o-series `max_completion_tokens`; Gemini 4 `thinkingLevel`/`thoughtSignature`; DeepSeek `reasoning_content` loop hygiene), `REASONING_STARVATION` budget boost + effort step-down, 3-stage pair-aware `CONTEXT_LENGTH` compaction, cross-provider `ENCRYPTED_REASONING_REJECTED` fail-soft, 4-stage stream watchdog, opt-in 10% token-bucket speculative hedging, 12-slot per-route `recentOutcomes`, bidirectional Anthropic <-> Responses SSE hardening. |
| `v5.3.0` | Zero-corruption streaming tool-call JSON auto-repair (`repairToolCallJson` across JSON, pre-flush buffered SSE, and post-flush append-only recovery), unified 4-provider prompt-cache economics (`openai`, `anthropic`, `gemini`, `deepseek` with weighted `estimatedTokensSaved`), opt-in Anthropic auto `cache_control` breakpoints, filterable `/api/telemetry/traces` query API. |
| `v5.4.0` | Degenerate streaming loop detection (`createStreamLoopDetector` + `createToolDoomLoopDetector` with code-fence/table/list/JSON false-positive guards) and clean auto-break, post-flush seamless mid-stream continuation with splice-boundary overlap deduplication, header-aware rate-limit headroom parsing (Go durations `650ms`/`1m30s`, ISO-8601, epoch, HTTP-date) with proactive pre-429 routing, 7-phase `omni.waterfall` request span ring (latest 20 requests). |
| `v5.5.0` | Cross-provider `json_schema` normalization (`normalizeStructuredOutputSchema`), zero-dep 2-stage structured-output schema healing (`validateJsonSchema` + 0ms `coerceToJsonSchema` local repair + Instructor-style JSONPath feedback retry), opt-in deterministic fast-to-frontier cascade escalation (`evaluateCascadeComplexity` + pre-flush quality-gate escalation + rolling 50-request `escalationRate` budget advisory). |
| `v5.6.0` | Multi-tenant singleflight request coalescing (leader-disconnect-surviving) and bounded 0ms exact LRU memoization (`computeTenantMemoKey`, `X-ColdCoffee-Cache: HIT|COALESCED`), 12-byte O(1) multimodal vision/PDF MIME sniffer and cross-provider normalization (`detectMediaTypeFromBase64`, `normalizeMultimodalPayload`, zero raw base64 in telemetry), and Envoy/Netflix Gradient2 closed-loop adaptive SLO buffer & hedge tuner (`minTtftMs`, `latencyGradient`, instant refusal snap-back, congestion hedge throttle). |
| `v5.7.0` | Zero-dep OpenTelemetry OTLP/HTTP JSON GenAI trace exporter (`otlp-exporter.js`, W3C `traceparent` + `X-ColdCoffee-Trace-Id`, pull `GET /v1/kernel/traces/otlp` + opt-in SSRF-guarded batch push), deterministic prefix-cache-safe MCP tool-schema minifier (`minifyToolDefinitions`, 20-45% schema tax cut preserving behavioral constraints & `cache_control`), and streaming thinking-token telemetry & runaway reasoning-budget guard (`reasoningGuard` pre-flush cut + stepped-down effort retry). |
| `v5.8.0` | Interactive session cost/token budget governor (`budget-guard.js`, `GET|POST /kernel/budget`, warn -> auto-downgrade -> local HTTP 429 block), outbound secret/PII egress DLP guard (`egress-guard.js`, 11 high-confidence rules + Shannon entropy + zero-FP allowlist, `audit`/`redact`/`block` + SSE-delta-aware reversible unmask), scrubbed per-request `transformDiff` for the live `[TRANSFORM DIFF]` Replay Drawer inspector, and surgical `mobile/src/core.js` parity (`detectDataUrlMime` 12-byte magic sniffer + unified 4-provider cache usage normalization). |
| `v5.9.0` | Hardening & Chaos-Sim milestone: opt-in loopback-only 8-vector Chaos-Sim Engine (`chaos-engine.js`, hard auto-disarm on `maxFaultCount` & `ttlMs`, `GET|POST /kernel/chaos`, resilience grade `A+`/`A`/`B`/`C`/`STANDBY`, 1-click 6-vector loopback proof battery), zero-dep Mulberry32 seeded property/fuzz suite (`desktop/tests/coldcoffee-kernel-fuzz.test.js`, `1,800+` deterministic assertions in ~152ms across SSE framing, JSON/schema repair, cross-protocol compaction, and ReDoS/scrubbing), and collapsible `CHAOS A+` Resilience Scorecard Drawer. |
| `v6.0.0` | Grand Release Capstone: composable 4-stage Middleware/Plugin Hook SDK (`middleware-pipeline.js`, `kernel.use(plugin)`, `.unref()` timeout & `failPolicy: 'open'|'closed'` isolation, `ctx.shortCircuit()`, RFC 7230/CRLF header sanitization, 2 built-in reference plugins `trace-tagger` & `cost-header-tagger`, `GET|POST /kernel/plugins`, Live Plugins Control Drawer) + zero-API-cost Offline Golden-Cassette Replay & Eval CLI (`desktop/scripts/kernel-replay-cli.cjs`, 8 built-in golden cassettes, `--cassette`, `--mode`, `--json`, `--assert-min-score=100`). |
| `v6.1.0` | Zero-dep RFC 6455 WebSocket Realtime proxy (`realtime-proxy.js`, `/v1/realtime`, `/v1/live/sessions`, `BidiGenerateContent`, `/v1/realtime/grok`, hard CSWSH `403` gate before `Sec-WebSocket-Accept`, pre-upgrade `429`/`503` failover, zero-copy binary audio + `voiceTtfaMs` wire-tap), strict `127.0.0.1`-only Local Inference Engine Discovery & Hybrid Failover (`local-discovery.js`, Ollama/LM Studio/llama-server/vLLM/MLX-LM with mandatory `num_ctx` compaction clamp), and UI `[SAVE AS CASSETTE]` + Two-Session Waterfall Diff (`PIN A` / `COMPARE B`). |

## Module Architecture

Located in `desktop/src/lib/coldcoffee-kernel/`:

1. `model-capabilities.js` — Declarative cross-provider request & schema normalizer.
   - Normalizes Claude 5.x / Opus 4.7+ (`temperature`, adaptive `thinking`, latest-4 `cache_control` clamp, opt-in `applyAnthropicAutoCacheBreakpoints`), GPT-6.x / 5.x / o-series (`max_completion_tokens`/`max_output_tokens`, sampling guard), Gemini 3/4 (`thinkingLevel`, `thoughtSignature`, contentless `MAX_TOKENS`), and DeepSeek V4.1/R1 (`reasoning_content` active-turn preservation).
   - Normalizes structured-output `json_schema` payloads across OpenAI strict mode, Anthropic `output_config.format`, Gemini `responseJsonSchema`, and compat fallback via `extractStructuredOutputSchema`, `computeSchemaDepth`, and `normalizeStructuredOutputSchema`, and strips cross-provider opaque reasoning via `stripEncryptedReasoning`.
   - Performs 12-byte O(1) multimodal MIME sniffing (`detectMediaTypeFromBase64`) and cross-provider image/PDF/text normalization (`normalizeMultimodalPayload`) across Anthropic, OpenAI Chat/Responses, and Gemini without fabricating missing URIs or leaking base64 into telemetry.
   - Provides deterministic prefix-cache-safe MCP/function tool-schema minification (`minifyToolDefinitions`) stripping non-behavioral metadata (`$schema`, `$id`, `$comment`, `readOnly`, `writeOnly`, redundant `title`, `examples`, `additionalProperties: true`) and capping verbose descriptions while preserving tool order, `type`, `required`, `properties`, `items`, `enum`, `const`, `additionalProperties: false`, `anyOf`/`oneOf`, `format`, and `cache_control`.
2. `circuit-breaker.js` — Failure-classified 3-state circuit breaker (`CLOSED`, `OPEN`, `HALF_OPEN`), concurrency-aware EWMA router, token-bucket hedge controller, header-aware rate-limit headroom tracker, deterministic cascade policy gate, and Gradient2 adaptive SLO tuner.
   - Classifies failures into `TRANSIENT_SERVER`, `RATE_LIMIT`, `QUOTA_EXHAUSTED`, `CREDENTIAL_REJECTED`, `REGION_BLOCKED`, `CONTEXT_LENGTH`, and `ENCRYPTED_REASONING_REJECTED`.
   - Parses `retry-after`, `retry-after-ms`, `x-ratelimit-*` (Go duration `ms` before `m`), and `anthropic-ratelimit-*` (ISO-8601) on every response (including `200 OK`), proactively de-prioritizing low-headroom routes (`<15%` weighted, `<5%` shifted) before hitting HTTP `429`.
   - Implements `<0.1ms` deterministic cascade complexity triage (`DEFAULT_ESCALATION_POLICY`, `normalizeEscalationPolicy`, `evaluateCascadeComplexity`), per-route `minTtftMs` & `latencyGradient` (`0.5..1.0`), closed-loop Gradient2 buffer tightening / refusal snap-back / congestion hedge throttling, per-route `inFlight`, 12-slot `recentOutcomes`, `headroom` snapshot, and Envoy-style 10% hedge token bucket (`+0.10/req`, `burst=5`, `-1.0/hedge`).
3. `wire-inspector.js` — Zero-delay SSE/JSON wire tap, secret scrubber, anomaly detector, JSON/schema healer, loop detector, and 4-provider cache accountant.
   - Redacts `Authorization`, `x-api-key`, `cookie`, `sk-*`, `ghp_*`, `Bearer *`, JWTs, PEM keys, and personal paths via `scrubText`, `scrubValue`, `scrubHeaders`, and `redactUrl`.
   - Exports `detectResponseAnomaly`, `createResponseAnomalyDetector`, `repairToolCallJson`, `validateJsonSchema`, `coerceToJsonSchema`, `formatSchemaErrorsCompact`, `createStreamLoopDetector`, `createToolDoomLoopDetector`, `resolveUsageProvider`, and `CACHE_SAVINGS_WEIGHTS`.
4. `session-scheduler.js` — Bounded O(1) concurrency tracker, tenant-isolated exact memo LRU, telemetry ring manager, and Omni-Telemetry snapshot projector.
   - Exports `computeTenantMemoKey` (double-hashed auth fingerprint + route + protocol + endpoint + model + canonical sorted JSON body) for zero cross-tenant cache bleed, maintains bounded LRU memo state (`memoMaxEntries <= 128`, `<= 128KB/entry`, `memoMaxBytes <= 8MB`), bounded session/event rings (`maxSessions = 64`, `maxEvents = 200`), 256-sample TTFT percentile ring, 60-slot `throughputHistory`, 4-provider `cacheByProvider` economics, rolling 50-request `escalationRate`, `sloTuner` metrics, and 20-request 7-phase `omni.waterfall`.
5. `protocol-router.js` — Loopback HTTP server, pre-first-token smart buffer, transparent self-heal engine, bidirectional protocol bridge (`/v1/responses` <-> `/v1/chat/completions` <-> `/v1/messages`), 3-stage pair-aware context compaction, 4-stage stream watchdog, speculative hedging racer, post-flush seamless continuation splicer, 2-stage schema healer (`X-ColdCoffee-Schema-Healed`), fast-to-frontier cascade escalator (`X-ColdCoffee-Cascade`), leader-disconnect-surviving singleflight coalescer & 0ms memo replayer (`X-ColdCoffee-Cache: HIT|COALESCED`), Gradient2 adaptive SLO feedback loop, streaming thinking-token runaway guard (`reasoningGuard`), and W3C `traceparent` / `X-ColdCoffee-Trace-Id` propagation.
6. `otlp-exporter.js` — Zero-dependency OpenTelemetry OTLP/HTTP JSON GenAI trace exporter.
   - Parses and propagates W3C `traceparent` (`00-<32hex>-<16hex>-<2hex>`), constructs scrubbed `resourceSpans[].scopeSpans[].spans[]` payloads with GenAI 2026 semantic attributes (`gen_ai.*`) plus `coldcoffee.*` runtime attributes, serves pull queries via `GET /v1/kernel/traces/otlp?limit=64`, and supports opt-in async batch pushing guarded by `allowRemoteEndpoint: false` (loopback-only SSRF protection) and `.unref()` timers.
7. `budget-guard.js` — Opt-in interactive session cost & token budget governor.
   - Estimates rolling-window USD spend and token counts using open-source blended reference pricing (`estimated: true`, honoring cached-read discounts), and enforces 3-tier actions (`>= warnAtRatio` warning + `X-ColdCoffee-Budget-Status`, `>= 100%` model/effort `downgrade`, or pre-upstream local `HTTP 429` `block`), controlled live via `GET|POST /kernel/budget`.
8. `egress-guard.js` — Opt-in outbound secret/PII egress DLP guard.
   - Scans outbound prompt/tool payloads with 11 high-confidence secret patterns (`PEM`, `AKIA/ASIA`, `ghp_`/`github_pat_`, `sk-ant-api03-`, `sk-*`, `sk_live_`/`rk_live_`, `xox*`, `AIza*`, DB URI credentials, JWT) plus Shannon entropy (`H >= 4.2`) with a strict zero-false-positive allowlist (`fixture`/`example`/`placeholder`/UUIDv4). Supports `audit`, syntax-safe `redact` (`__CC_REDACTED_<CAT>_<N>__` with optional ephemeral in-memory reversible SSE unmask), and pre-upstream `HTTP 400` `block`, strictly emitting categories/paths only (never secret values).
9. `chaos-engine.js` — Opt-in loopback-only Chaos-Sim Engine & Resilience Scorecard.
   - Defaults strictly to `enabled: false`, bounded to `127.0.0.1` loopback with hard auto-disarm (`maxFaultCount` clamped `1..100` + `ttlMs` clamped `5000..300000` with `.unref()` timer cleaned in `stop()`).
   - Implements 8 deterministic fault vectors (`refusal_burst`, `reasoning_starvation`, `loop_chanting`, `midstream_cutoff`, `malformed_tool_json`, `schema_violation`, `rate_limit_429_storm`, `latency_jitter`), a `<400ms` zero-network `runLoopbackBattery` proof runner, bounded `recentDrills` (latest 16), and resilience grading (`A+` >= 98%, `A` >= 90%, `B` >= 75%, `C` < 75%, `STANDBY` at 0 drills).
10. `middleware-pipeline.js` — Composable 4-stage Middleware / Plugin Hook SDK.
    - Supports `kernel.use(plugin)` with `{ name, version, priority, enabled, failPolicy: 'open' | 'closed', timeoutMs: 250 (10..2000), onRequest(ctx), onRouteSelect(ctx, candidates), onResponse(ctx, res), onEvent(ev) }` executed in ascending `priority` order (registration-order tie-break).
    - Wraps every hook in `.unref()` timeouts and `try/catch`: `failPolicy: 'open'` records `plugin_error` and continues cleanly (`inFlight === 0`), `failPolicy: 'closed'` returns `HTTP 503` (`plugin_failed_closed`), and `ctx.shortCircuit({ status, body, headers })` responds pre-upstream (`plugin_short_circuit`, `flags.pluginShortCircuit = true`) saving upstream billing.
    - Ships 2 built-in reference plugins via `createBuiltinPlugins()`: `trace-tagger` (`priority: 10`, stamps `X-Request-Id` & `X-ColdCoffee-Kernel: 6.0.0`) and `cost-header-tagger` (`priority: 90`, stamps `X-ColdCoffee-Est-Usd` & `X-ColdCoffee-Cache-Status`), toggleable live via `GET|POST /kernel/plugins`.
11. `realtime-proxy.js` — Zero-dependency RFC 6455 WebSocket Realtime Proxy (`node:http` `upgrade` + `node:net`/`node:tls` + `node:crypto`).
    - Proxies `/v1/realtime`, `/v1/live/sessions`, `/v1beta/models/*:BidiGenerateContent`, and `/v1/realtime/grok`.
    - Enforces hard CSWSH protection before `Sec-WebSocket-Accept` (rejects missing/non-loopback `Host` or non-loopback/`null` `Origin` with `HTTP/1.1 403 Forbidden`, emitting `realtime_cswsh_blocked`), strips `openai-insecure-api-key.*` subprotocols from telemetry, fails over on pre-upgrade `429`/`503`, forwards opcode `0x2` binary audio zero-copy, taps opcode `0x1` JSON frames for `voiceTtfaMs` / `realtimeTurns` / `session_resumption_update`, and tears down sockets cleanly on `kernel.stop()`.
12. `local-discovery.js` — Strict `127.0.0.1`-Only Passive Local Inference Discovery & Hybrid Failover.
    - Probes only loopback `127.0.0.1` (`300ms` bounded `.unref()` timers; never scans LAN/non-loopback) for Ollama (`:11434`), LM Studio (`:1234`), llama-server (`:8080`), vLLM (`:8000`), and MLX-LM (`:8081`), exposed via `GET /kernel/local-engines` & `POST /kernel/local-engines/probe`.
    - Powers opt-in `selfHeal.localHybrid` (`cloud-first-local-fallback` / `local-first-cloud-escalate`) with mandatory context compaction (`maxContextTokens * 0.85`) and Ollama `options.num_ctx` clamping to prevent local OOM when failing over from large cloud contexts.
13. `relay-link.js` — Official ColdCoffee Relay (`coldcoffeeai.com`) visual linkage engine (`ColdCoffeeRelayLink`) with live RTT probing (`.unref()` timer hygiene), 6 flagship tier grouping, and Cloud-Workflow x Local-105-Skills synergy metrics without retaining plaintext keys.
14. `index.js` — Public `ColdCoffeeKernel` facade (`KERNEL_VERSION = '6.1.0'`), `createColdCoffeeKernel()` factory, `kernel.use()`/`getPlugins()`/`setPlugin()`/`getLocalEngines()`/`probeLocalEngines()`, full submodule exports, and standalone loopback CLI runner.

### Mobile Core Parity (`mobile/src/core.js`, GPL-3.0-only)
- Browser-safe O(1) 12-byte magic-byte MIME sniffer (`detectDataUrlMime` / `repairDataUrlMime`, explicit `RIFF....WEBP` check so WAV never false-matches) wired into `fileContentPart` and `requestBody` to prevent PNG-as-JPEG upstream 400s on mobile uploads.
- Unified 4-provider cache usage normalizer (`normalizeStreamUsage`) in `consumeChatStream` mapping OpenAI Responses `input_tokens_details.cached_tokens`, Anthropic `cache_read_input_tokens`, Gemini `cachedContentTokenCount`, and DeepSeek `prompt_cache_hit_tokens` into `usage.prompt_tokens_details.cached_tokens`.

## HTTP and SSE Endpoints

### Kernel Loopback Server (`127.0.0.1:<kernelPort>`)

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/v1/responses` | OpenAI Responses API proxy (SSE + JSON) with self-heal, schema heal, loop break, continuation, and failover |
| `POST` | `/v1/chat/completions` | OpenAI Chat Completions proxy (SSE + JSON) with full v6.1 plugins, hybrid local failover, healing, Chaos-Sim, DLP, budget, memo/coalesce, MCP minifier, thinking guard, and multimodal pipeline |
| `POST` | `/v1/messages` | Anthropic Messages proxy (SSE + JSON) with auto cache breakpoints, plugins, thinking/MIME/MCP normalization, DLP/budget guard, and bridge |
| `POST` | `/v1beta/models/*` | Gemini `generateContent` / `streamGenerateContent` compatibility and cache accounting |
| `UPGRADE` | `/v1/realtime` · `/v1/live/sessions` · `*:BidiGenerateContent` · `/v1/realtime/grok` | Zero-dep RFC 6455 WebSocket Realtime proxy with CSWSH `403` gate, pre-upgrade failover, zero-copy binary audio, and `voiceTtfaMs` wire-tap |
| `GET` | `/v1/models` | Aggregated model catalog across enabled routes |
| `GET` | `/healthz` | Lightweight liveness probe (`version`, `uptimeMs`, healthy/total route counts) |
| `GET` | `/v1/kernel/telemetry` | Full v6.1 telemetry JSON snapshot (incl. `realtime`, `localEngines`, `plugins`, `chaos`, `budget`, DLP metrics, and `transformDiff`), or live SSE when `Accept: text/event-stream` or `?stream=1` |
| `GET` | `/v1/kernel/traces/otlp` | Scrubbed W3C OTLP/HTTP JSON GenAI trace batch (`?limit=64`, clamped `1..200`, ready for Langfuse/Phoenix/Jaeger/Tempo) |
| `GET` / `POST` | `/kernel/local-engines` · `/kernel/local-engines/probe` | Inspect or trigger passive `127.0.0.1`-only local inference engine discovery (Ollama / LM Studio / llama-server / vLLM / MLX-LM, loopback Host+Origin gated) |
| `GET` / `POST` | `/kernel/plugins` | List registered middleware plugins & live stats, or toggle/configure `{ name, enabled?, failPolicy?, timeoutMs? }` (loopback Host+Origin gated) |
| `GET` / `POST` | `/kernel/budget` | Read, live-update, or `{ reset: true }` session cost/token budget ceilings and actions |
| `GET` / `POST` | `/kernel/chaos` | Read Chaos-Sim resilience scorecard or invoke `{ action: 'arm' \| 'disarm' \| 'run_battery' \| 'reset' }` (strictly loopback-only, auto-disarms) |
| `GET` | `/kernel/telemetry` | Real-time SSE stream pushing `event: snapshot` followed by live `event: kernel:event` frames |
| `GET` | `/kernel/status` | Full scrubbed kernel status, public routes (no keys), circuit/headroom/gradient states, metrics, and `relayLink` |
| `GET` / `POST` | `/kernel/self-heal` | Read or live-update v6.1 `selfHeal` policy (`enabled`, `bufferChars`, `enableToolJsonRepair`, `autoCacheBreakpoints`, `enableLoopBreaker`, `enableAutoContinue`, `maxContinuations`, `enableSchemaHealing`, `maxSchemaRetries`, `escalationPolicy`, `enableMemoCache`, `enableCoalescing`, `memoTtlMs`, `memoMaxEntries`, `memoMaxBytes`, `enableMultimodalNormalize`, `adaptiveSloTuner`, `toolSchemaMinifier`, `reasoningGuard`, `otlpExporter`, `budgetGuard`, `egressGuard`, `chaosEngine`, `localHybrid`) |
| `GET` | `/kernel/relay/status` | Scrubbed ColdCoffee Relay linkage status (`isOfficial`, `rttMs`, 6 flagship tiers, synergy metrics) |
| `POST` | `/kernel/relay/switch` | Live active relay model/line switch emitting `relay:model_switch` over IPC and SSE |

### WorkBuddy Cockpit Telemetry Endpoints (`127.0.0.1:<cockpitPort>`, strict loopback `Host` + `Origin` gated)

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/status` | Combined Cockpit status, skills summary, and live v6.1 kernel telemetry |
| `GET` | `/api/telemetry` | Scrubbed v6.1 telemetry JSON (or live SSE via `?stream=1`) |
| `GET` | `/api/telemetry/stream` | Live SSE stream (`snapshot`, `kernel:event`, plus named v5.1-v6.1 events) |
| `GET` | `/api/telemetry/otlp` | Scrubbed W3C OTLP/HTTP JSON GenAI trace pull endpoint (`?limit=64`, loopback Host/Origin gated) |
| `GET` / `POST` | `/api/local-engines` · `/api/local-engines/probe` | Inspect or trigger passive `127.0.0.1`-only local inference discovery (loopback Host/Origin gated) |
| `GET` / `POST` | `/api/plugins` | List or live-toggle middleware plugins (`enabled`/`failPolicy`/`timeoutMs`, loopback Host/Origin gated) |
| `GET` / `POST` | `/api/budget` | Read, patch, or reset live session budget ceilings (loopback Host/Origin gated) |
| `GET` / `POST` | `/api/chaos` | Read Chaos-Sim resilience scorecard or trigger loopback proof battery / arm / disarm / reset (loopback Host/Origin gated) |
| `GET` | `/api/telemetry/traces` | Filterable trace query (`?type=all|heal|fallback|compact|hedge|tool|loop|continue|headroom|schema|cascade|memo|media|slo|otlp|thinking|minify|dlp|budget|chaos|plugins|realtime|local&route=...&limit=1..200&q=...`) |
| `GET` / `POST` | `/api/self-heal` | Live v6.1 self-heal mode and toggle control synchronized with the kernel |
| `GET` | `/api/diagnostics/export` | Guaranteed secret- and path-scrubbed diagnostic bundle (`sanitized: true`, `schemaVersion: '6.1.0'`, supports `?download=1` and `?format=markdown`) |
| `POST` | `/api/demo/inject` | Safe local demo scenario injector (`refusal-heal`, `protocol-fallback`, `reasoning-starvation`, `context-compact`, `hedge-race`, `tool-json-repair`, `loop-break`, `stream-continue`, `headroom-low`, `schema-heal`, `cascade-escalate`, `memo-coalesce`, `media-repair`, `slo-tuner`, `thinking-guard`, `tool-minify`, `otlp-export`, `egress-dlp`, `budget-guard`, `chaos-battery`, `plugin-pipeline`, `realtime-voice`, `local-hybrid`, `full-cycle`, `reset`) |

## Telemetry Event Catalog (47+ Scrubbed Events)

| Category | Event Types |
| --- | --- |
| Session Lifecycle | `session:start`, `session:phase`, `session:tool`, `session:file_op`, `session:failover`, `session:done`, `session:error`, `circuit:change` |
| Self-Heal & Protocol Bridge | `refusal_detected`, `self_heal_started`, `self_heal_succeeded`, `self_heal_exhausted`, `protocol_fallback`, `kernel:self_heal_config` |
| Capability, Compaction & Hedging | `model_normalized`, `reasoning_starvation_healed`, `context_compacted`, `hedge_won`, `hedge_cancelled` |
| Tool JSON, Loop, Continuation & Headroom | `tool_json_repaired`, `loop_detected`, `loop_broken`, `stream_continued`, `headroom_low` |
| Structured Output & Cascade Escalation | `schema_validation_failed`, `schema_healed`, `cascade_escalated`, `cascade_budget_warn` |
| Memoization, Coalescing, Multimodal & SLO | `cache_memo_hit`, `request_coalesced`, `multimodal_repaired` (metadata only, zero raw base64), `slo_tuner_adjusted` |
| OTLP, MCP Minifier & Thinking Guard | `tool_schema_minified`, `thinking_runaway_stopped`, `otlp_batch_exported` |
| Session Budget & Outbound Egress DLP | `budget_warning`, `budget_downgraded`, `budget_exceeded`, `egress_secret_detected` (categories & paths only, zero secret values) |
| Loopback Chaos-Sim Engine | `chaos_fault_injected`, `chaos_drill_completed` |
| Middleware / Plugin Hook SDK | `plugin_short_circuit`, `plugin_error`, `plugin_toggled` |
| WebSocket Realtime & Local Hybrid | `realtime_connected`, `realtime_closed`, `realtime_cswsh_blocked`, `local_engines_probed`, `hybrid_local_fallback` |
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
    enableMemoCache: true,
    enableCoalescing: true,
    enableMultimodalNormalize: true,
    adaptiveSloTuner: { enabled: true, minBufferMs: 250, maxBufferMs: 900 },
    toolSchemaMinifier: { enabled: true, maxDescChars: 240 },
    reasoningGuard: { enabled: true, maxThinkingTokens: 8192, maxThinkingMs: 45000, enableThinkingLoopBreak: true },
    otlpExporter: { enabled: false, endpoint: 'http://127.0.0.1:4318/v1/traces', allowRemoteEndpoint: false },
    budgetGuard: { enabled: true, maxUsdPerSession: 2.0, warnAtRatio: 0.80, onExceed: 'downgrade' },
    egressGuard: { enabled: true, mode: 'redact', entropyThreshold: 4.2, reversibleUnmask: false },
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

// Register a composable v6.0 middleware plugin (4-stage hook SDK)
kernel.use({
  name: 'health-shortcircuit',
  version: '1.0.0',
  priority: 25,
  failPolicy: 'open',
  timeoutMs: 250,
  onRequest(ctx) {
    if (ctx.body?.metadata?.ping === true) {
      ctx.shortCircuit({ status: 200, body: { ok: true, kernel: '6.0.0' } });
    }
  },
});

const unsubscribe = kernel.onEvent((event) => {
  // Scrubbed real-time v6.0 telemetry event
});

await kernel.start();
const snapshot = kernel.snapshot();
unsubscribe();
await kernel.stop();
```

## Offline Golden-Cassette Replay & Eval CLI (`kernel-replay-cli.cjs`)

Run zero-API-cost, zero-network offline regression suites against ColdCoffee Native Kernel v6.0.0 using the built-in 8-case golden cassette suite (`coldcoffee-cassette-v1`: refusal self-heal, reasoning starvation, tool-JSON repair, schema local coerce, degenerate loop break, seamless continuation, egress DLP redact, and plugin short-circuit) or supply custom sanitized cassettes:

```bash
# Run built-in 8-case golden cassette suite and fail CI if score < 100
node desktop/scripts/kernel-replay-cli.cjs --assert-min-score=100

# Run with custom cassette file, self-heal mode, and machine-readable JSON output
node desktop/scripts/kernel-replay-cli.cjs --cassette=path/to/cassette.json --mode=balanced --json
```

## Standalone CLI & Verification

```bash
COLDCOFFEE_KERNEL_PORT=41935 \
COLDCOFFEE_KERNEL_ROUTES='[{"id":"primary","baseUrl":"http://127.0.0.1:9001","priority":1}]' \
node desktop/src/lib/coldcoffee-kernel/index.js
```

Verify syntax, unit tests, deterministic seeded property/fuzz suite (`1,800+` assertions), offline cassette replay CLI, and open-source benchmark suite locally:

```bash
cd desktop && npm run check
FUZZ_SEED=0xC0FFEE59 node --test desktop/tests/coldcoffee-kernel-fuzz.test.js
node desktop/scripts/kernel-replay-cli.cjs --assert-min-score=100
node desktop/scripts/eval-kernel-bench.cjs
```

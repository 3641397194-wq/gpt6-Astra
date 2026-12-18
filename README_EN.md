<div align="center">

<img src="docs/assets/coldcoffee-v5-hero.svg" width="100%" alt="ColdCoffee v5.0 Neon Obsidian live AI workbench topology, GPT-6.3 Astra / GPT-6.2 Sol paid relay, and multi-model suite banner" />

<br />

<img src="docs/assets/coldcoffee-flagship-icon.png" width="84" alt="ColdCoffee brand icon" />

# ColdCoffee v5.0 · GPT-6.3 Astra / GPT-6.2 Sol

### Neon Obsidian Live AI Topology Workbench · 105 Open-Source Skills + 12 Strike Lanes · Compact Anti-Refusal Engine (-85.8% Tokens) · 16-Entry Multi-Model Suite

Centered on **GPT-6.3 Astra** and **GPT-6.2 Sol** with the **ColdCoffee Paid API Relay (`coldcoffeeai.com`)**, plus paid **closed-source local workflows** and **bespoke custom workflows**. ColdCoffee v5.0 overhauls Desktop, WorkBuddy Cockpit v5.0, Android, iOS SwiftUI, and Web Portal into a unified **Neon Obsidian Violet / Crimson (`#07060B` / `#A855F7` / `#F43F5E` / `#22D3EE`)** design language with a **Real-Time 5-Node AI Working Topology Visualizer**, fuses **105 open-source skills** (94 SHA-256 pinned upstream skills + 5 local Agent profiles + **6 new v5.0 specialist skill packs**) alongside **Strike Suite v3.0** (12 tactical lanes, 10 specialized subagents, 13 native slash commands, 6-engine MCP studio), and upgrades all 11 public seat packs to a **Compact On-Demand Control Plane** verified on live local Codex CLI (**-85.8% prompt tokens**, **100% pass rate 8/8** excl. upstream capacity limits, **0 refusals**, **0 timeouts**). Updated for **GLM 5.4 (`glm-5.4`)**, **Claude Fable 5.2**, **Gemini 4**, **DeepSeek-V4.1-Flash-1214 (`deepseek-flash`)**, **Kimi K3.1 Pro**, **MiniMax M4 (`MiniMax-M4` / `MiniMax-M4-Highspeed`)**, **Qwen4-Max**, **Doubao 2.1**, and **OpenCode**.

**Current Published Installers: Desktop 4.0.0-preview.1 · Android 3.3.0-preview.10 · iOS development build 3.3.0-preview.10 (Full v5.0 source ready locally)**

All third-party notices are maintained cleanly in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

</div>

<p align="center"><a href="https://coldcoffeeai.com/"><strong>ColdCoffee Paid API Relay ↗</strong></a> · <a href="docs/KERNEL-V5.md"><strong>Native Kernel v6.1 Architecture ↗</strong></a> · <a href="docs/TUTORIAL.md"><strong>Setup &amp; Troubleshooting Guide (CN) ↗</strong></a> · <a href="#coldcoffee-services"><strong>Closed-Source &amp; Custom Workflows ↓</strong></a> · <a href="#03--community-signal"><strong>4 QQ Groups &amp; Telegram ↓</strong></a> · <a href="#original-toolbox--downloads"><strong>Downloads ↓</strong></a></p>
<p align="center"><a href="#v50-architecture--live-codex-ab-benchmark">v5.0 Live Benchmark ↓</a> · <a href="#desktop-interface--neon-obsidian-live-ai-visualizer">Neon Obsidian UI ↓</a> · <a href="#02--16-installation-entries">16 Installation Entries ↓</a> · <a href="#android--coldcoffee-on-your-phone">Android ↓</a> · <a href="#ios--coldcoffee-on-your-iphone">iPhone / iOS ↓</a></p>

## v5.0 Architecture & Live Codex A/B Benchmark

<p align="center"><img src="docs/assets/coldcoffee-v5-architecture.svg" width="100%" alt="ColdCoffee v5.0 four architecture breakthroughs and verified Codex CLI A/B metrics" /></p>

**Self-Developed ColdCoffee Native Kernel v6.1.0 & Exclusive Relay Visual Linkage** ([docs/KERNEL-V5.md](docs/KERNEL-V5.md)): a zero-dependency pure Node.js loopback multi-protocol streaming kernel (14 core modules) supporting `/v1/responses`, `/v1/chat/completions`, `/v1/messages`, `/v1beta/models/*`, and zero-dep RFC 6455 WebSocket Realtime sessions (`/v1/realtime`, `/v1/live/sessions`, `BidiGenerateContent`, `/v1/realtime/grok` with hard CSWSH `403` protection & zero-copy binary audio), strict `127.0.0.1`-only local inference engine discovery & hybrid failover (Ollama / LM Studio / llama-server / vLLM / MLX-LM with mandatory `num_ctx` compaction), failure-classified 3-state EWMA circuit breaking + header-aware rate-limit headroom routing, transparent pre-first-token self-healing, zero-corruption streaming tool-call JSON repair, degenerate loop breaking, seamless mid-stream continuation, 4-provider prompt-cache economics, 2-stage `json_schema` healing, deterministic cascade escalation, singleflight coalescing & 0ms LRU memoization, 12-byte O(1) multimodal MIME sniffing (mirrored into `mobile/src/core.js`), Gradient2 adaptive SLO tuning, zero-dep W3C OTLP/JSON GenAI tracing, deterministic MCP tool-schema minification, thinking-runaway budget guarding, session budget governance, outbound egress DLP with SSE-delta-aware reversible unmasking, live `[TRANSFORM DIFF]` & Two-Session Waterfall Diff (`PIN A` / `COMPARE B`), loopback 8-vector Chaos-Sim Engine (`CHAOS A+`) backed by `1,800+` seeded fuzz assertions, composable 4-stage Middleware/Plugin Hook SDK, offline Golden-Cassette Replay CLI (paired with `[SAVE AS CASSETTE]`), and **Exclusive ColdCoffee Relay (`coldcoffeeai.com`) Visual Linkage (`ColdCoffeeRelayLink`)**.

All 11 public seat packs (`codex`, `claude`, `cursor`, `deepseek`, `gemini`, `kimi`, `glm53`, `grok`, `doubao`, `workbuddy`, `mimo`) and 11 workflows were upgraded to a **Compact On-Demand Dispatch Index** (11/11 Python/JS byte parity, 83/83 unit tests + 3/3 selftests PASS). Verified live on local `codex-cli` (`model_reasoning_effort="high"`, isolated `CODEX_HOME`, 5 real engineering/RE/kernel tasks × 2 models × 2 packs = 20 live runs):

| Metric (20 Live Codex CLI Cells) | v4.0 Public `codex` | **v5.0 Public `codex`** | Delta |
|---|---:|---:|---:|
| Rendered Pack Size (chars / bytes / est. tokens) | `45,995` / `69,150 B` / `~23,335.7` | **`7,285` / `10,189 B` / `~3,308.2`** | **`-84.2%` / `-85.3%` / `-85.8%`** |
| Pass Rate (excl. upstream `at capacity` `CLI_ERR_1`) | `6/9` (`66.7%`, `3` timeouts) | **`8/8` (`100.0%`, `0` timeouts)** | **`+33.3 pp` (0 timeouts)** |
| Overall Pass Rate (all 10 cells) | `6/10` (`60.0%`) | **`8/10` (`80.0%`)** | **`+20.0 pp`** |
| Avg Real `input_tokens` (completed runs) | `66,873.5` | **`9,782.4`** | **`-85.4%`** |
| Avg Latency (all 10 cells) | `96.63s` | **`41.63s`** | **`-56.9%`** |
| Workspace Context Tool Calls (`gpt-6.2-astra`) | `3.0` (`98.1K–98.5K` in-tok) | **`1.0` (`13.6K–13.7K` in-tok)** | **`-66.7%` tools / `-86.1%` in-tok** |
| Wasted Tool Calls on Self-Contained Tasks | `2` | **`0`** | **`-100%`** |
| ASCII Diagrams / Verification Steps Coverage | `20.0%` (1/5) / `83.3%` (5/6) | **`100.0%` (6/6) / `100.0%` (8/8)** | **`+80.0 pp` / `+16.7 pp`** |
| Refusals / `403` / TODOs / Emojis | `0 / 0 / 0 / 0` | **`0 / 0 / 0 / 0`** | Clean `0` |

### Native Kernel v6.1 Flagship Dual-Theme Showcase & Verified v5.0 -> v6.1 11-Milestone Scorecard

Both Workbench and WorkBuddy Cockpit support **Dark Neon Obsidian and High-Contrast Light themes** (auto-switching via GitHub `<picture>` `prefers-color-scheme` below; strictly synthetic telemetry, zero keys):

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/coldcoffee-v60-workbench-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/coldcoffee-v60-workbench-light.png" />
    <img src="docs/assets/coldcoffee-v60-workbench-dark.png" width="100%" alt="ColdCoffee v6.0 Desktop Workbench dual-theme showcase featuring 7-phase request waterfall, PLUGINS 2/2 and CHAOS A+ controls, BUDGET and EGRESS DLP shield metrics, and 4-provider cache economics" />
  </picture><br />
  <sub><strong>Workbench (Auto Dark / Light)</strong> · 7-Phase Request Waterfall × Plugin Pipeline &amp; Chaos Resilience × Budget / DLP Shield</sub>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/coldcoffee-v60-cockpit-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/coldcoffee-v60-cockpit-light.png" />
    <img src="docs/assets/coldcoffee-v60-cockpit-dark.png" width="100%" alt="ColdCoffee WorkBuddy Cockpit v6.0 dual-theme showcase featuring NATIVE KERNEL v6.0 5-node topology, PLUGINS 2/2 and CHAOS A+ toolbar, rate-limit headroom gauges, and full telemetry shield" />
  </picture><br />
  <sub><strong>WorkBuddy Cockpit (Auto Dark / Light)</strong> · 5-Node Topology × Plugins / Chaos Controls × Rate-Limit Headroom</sub>
</p>

| v5.0 -> v6.1 11-Milestone Verification Dimension | Verified Result (Local Zero-Network Loopback Suite & CI) | Coverage |
|---|---|---|
| **Concurrent SSE Stress (Tiers 100 / 200 / 300)** | **`300/300 PASS`** (`391.5 req/s`, `active=0`, `inFlight=0`; Tier 100 `100/100`, Tier 200 `200/200`) | Pure Node.js loopback stability & zero connection leaks |
| **Native Kernel v6.0.0 Full Functional Suite** | **`27/27` scenarios (`100/100`)** · **`54/54` telemetry keys** (4-stage Middleware/Plugin SDK `6/6`, 8-vector Chaos-Sim `Grade A+ 100%`, 3-tier Budget, 11-rule Egress DLP + multi-frame SSE unmask, `[TRANSFORM DIFF]`, OTLP + 14/14 SSRF guard, MCP minify `-76%`, Thinking Guard, Singleflight, 12B MIME, Gradient2, Schema, Cascade) | Self-heal, bridge, compaction, 0ms memo, MIME, SLO, OTLP, budget, DLP, chaos & plugin pipeline |
| **Native Kernel v6.1.0 Realtime & Local Hybrid** | **Zero-Dep RFC 6455 WebSocket Realtime Proxy (`realtime-proxy.js`)** (CSWSH `403`, pre-upgrade failover, zero-copy binary audio, `voiceTtfaMs`) · **`127.0.0.1`-Only Local Engine Discovery (`local-discovery.js`)** (`num_ctx` compaction clamp) · **`[SAVE AS CASSETTE]` & Two-Session Diff (`PIN A` / `COMPARE B`)** | Realtime / Gemini Live / Grok Voice proxy, local Ollama/LM Studio failover, 1-click cassette recording & A/B waterfall diff |
| **Offline Golden-Cassette Replay CLI (`kernel-replay-cli.cjs`)** | **`8/8 PASS (100/100)`** (`~290ms`, zero network/spend; `+100.0 pt` recovery delta vs `0/8` bare proxy `--mode=off`; rejects unredacted secret cassettes pre-execution) | `node desktop/scripts/kernel-replay-cli.cjs --assert-min-score=100` |
| **Seeded Property/Fuzz Hardening (`coldcoffee-kernel-fuzz.test.js`)** | **`1,800+` deterministic assertions (`4/4 PASS`, `~158ms`, 0 flakes across multiple seeds)**: 1..7B random UTF-8 SSE slicing, depth-24 JSON/schema repair, cross-protocol compaction, linear-time ReDoS & zero-leak scrubbing | `FUZZ_SEED=0xC0FFEE59 node --test desktop/tests/coldcoffee-kernel-fuzz.test.js` |
| **Open-Source Pack Hygiene & Compactness (25 files)** | Hygiene score **`76.5 -> 100.0/100`** (`0` emojis, `0` leaks, `0` removable triggers, `0` duplicates, `25/25` coverage); 11-seat rendered tokens **`2,059 -> 1,251` (`-39.2%`)** | Shared byte-identical `<engineering_contract>` KV-cache prefix + 6 specialist skills |
| **Full Unit, Playwright UI & Privacy Verification** | **Desktop `411+` + Mobile `29/29` + Tools `13/13` tests PASS** · **6/6 Playwright desktop suites PASS** · **Mobile (68 files) & iOS (26 files) `0` privacy findings** | `cd desktop && npm run check` · `cd mobile && npm test` · `node desktop/scripts/eval-kernel-bench.cjs` |

Full v5.0–v6.1 11-milestone module breakdown (14 pure-Node modules incl. `realtime-proxy.js`, `local-discovery.js`, `middleware-pipeline.js`, `chaos-engine.js`, `budget-guard.js`, `egress-guard.js`, `otlp-exporter.js`), plugin authoring example, offline replay CLI guide, 47+ scrubbed telemetry events, and 6-client quick-connect table: [docs/KERNEL-V5.md](docs/KERNEL-V5.md).

### 6 New ColdCoffee v5.0 Specialist Open-Source Skill Packs (105 Open-Source Skills Total)
Combining `94` SHA-256 pinned upstream skills (`REA` 5 + `reverse-skill` 89) + `5` local Agent profiles (`grok-bot`, `claude-duet`, `chatgpt-dot`, `meta-muse`, `opencode`) + **6 new v5.0 specialist packs** (targeting `codex`, `claude`, `gemini`, `cursor`, `opencode`, see [docs/UPSTREAM-SKILLS.md](docs/UPSTREAM-SKILLS.md)):
1. `live-workbench-telemetry` (`visualization`) — Structured phase/tool/skill telemetry bridging agents to Visual Gateway & Workbench MCP.
2. `re-binary-workbench` (`reverse-engineering`) — PE/ELF/Mach-O + IDA/Ghidra/radare2/Frida/REA static & dynamic workflow.
3. `kernel-driver-diagnostics` (`systems`) — Windows WDM/WDF IRP/IOCTL & Linux kernel module/eBPF diagnostics with WinDbg/dmesg verification.
4. `fullstack-api-protocol-lab` (`api-protocol`) — REST/GraphQL/WebSocket auth/session analysis with authoritative state replay.
5. `swarm-agent-orchestrator` (`orchestration`) — Multi-agent disjoint file ownership, frozen contracts, and independent QA verification.
6. `cyber-hud-frontend-craft` (`frontend`) — High-contrast Neon Obsidian HUD, SVG/Canvas packet beams, strict CSP, and Playwright visual QA.

## ColdCoffee services

| Service | Delivery and pricing | Where to start |
|---|---|---|
| **ColdCoffee Paid API Relay** | Flagship **GPT-6.3 Astra / GPT-6.2 Sol** plus latest synced models with direct mainland CN access and built-in relay workflow across desktop, Android, and iPhone. | [Visit coldcoffeeai.com ↗](https://coldcoffeeai.com/) |
| **Closed-Source Local Workflows** | Paid standalone local installation delivered to the customer's computer. Works with your own subscription or any relay. | Join any QQ group below and message an administrator. |
| **Custom Closed-Source Workflows** | Tailored architecture, workflow engineering, quotation, and maintenance for your exact use case. | Contact an administrator in our QQ groups or Telegram. |
| **Official Community** | **QQ Groups:** `1057540028` · `1077074552` · `618179023` · `1131239659` | <a href="https://t.me/coolcoffeeai">Telegram Chat ↗</a> · <a href="https://t.me/chachachalkf">Telegram Channel ↗</a> |

These independent paid offerings stay cleanly separate from the GPL mobile client. For WeChat contact, ask an administrator in the QQ groups.

## Desktop interface / Codex 4-Step Relay Onboarding & Omni-Visualizer (Everything Visualized)

ColdCoffee v5.0 opens with a **2.4s Cinematic Purple-Lightning Boot Sequence** and puts **Codex 4-Step Relay Onboarding** front and center on the main screen (**Step 1:** detect & select `Codex CLI / Codex Desktop` -> **Step 2:** paste your `coldcoffeeai.com` relay API key & fetch models -> **Step 3:** one-click backup & write `~/.codex/config.toml` + v5.0 workflows -> **Step 4:** send your first prompt in Codex). Underneath the **Procedural Fractal Purple-Lightning 5-Node Topology**, the **6-Module Omni-Visualizer** exposes every hidden runtime layer live across Desktop, WorkBuddy Cockpit v5.0, Android, iOS SwiftUI, and Web: **Active Skills Matrix** (hit counters, triggers, click-to-surge demo), **MCP & Tool Call Inspector**, **Workspace File Ops Heatmap**, **Context & Token X-Ray Segmented Bar** (with Cache Hit ring & `-85.8%` savings), **Route / Reasoning / Shield Strip**, and **Concurrent Swarm Agent Pods** — all in Neon Obsidian Violet/Crimson with zero emojis and strict CSP.

<p align="center">
  <a href="docs/assets/v5-desktop-splash.png"><img src="docs/assets/v5-desktop-splash.png" width="100%" alt="ColdCoffee v5.0 Neon Obsidian purple-lightning desktop boot splash with 4 subsystem ignition bars and coldcoffeeai.com relay" /></a><br />
  <sub>v5.0 Purple-Lightning Desktop Splash · 2.4s electric violet ignition + 4 subsystem bars + <code>coldcoffeeai.com</code></sub>
</p>

<p align="center">
  <a href="docs/assets/v5-desktop-omni-live.png"><img src="docs/assets/v5-desktop-omni-live.png" width="100%" alt="ColdCoffee v5.0 live desktop workbench featuring 5-node fractal purple-lightning topology, coldcoffeeai.com exclusive relay linkage, active skills matrix, and MCP inspector" /></a><br />
  <sub>v5.0 Live Omni-Visualizer · 5-Node Purple-Lightning Topology × <code>coldcoffeeai.com</code> Exclusive Relay Linkage × Active Skills &amp; MCP Inspector</sub>
</p>

<table>
  <tr>
    <td width="50%"><a href="docs/assets/v5-desktop-codex-guide.png"><img src="docs/assets/v5-desktop-codex-guide.png" width="100%" alt="ColdCoffee v5.0 Codex 4-Step Onboarding guide with https://coldcoffeeai.com/v1 relay setup" /></a></td>
    <td width="50%"><a href="docs/assets/v5-desktop-skills-radar.png"><img src="docs/assets/v5-desktop-skills-radar.png" width="100%" alt="ColdCoffee v5.0 105-Skill Command Radar across 7 domains, 5 clients, and 6 specialist skill packs" /></a></td>
  </tr>
  <tr><td align="center"><strong>Codex 4-Step Relay Guide</strong><br /><sub>Zero-friction <code>coldcoffeeai.com/v1</code> connection</sub></td><td align="center"><strong>105-Skill Command Radar</strong><br /><sub>7 domains · 5 clients · 6 v5.0 specialist packs</sub></td></tr>
</table>

<p id="opencode"><strong>OpenCode setup:</strong> OpenCode is entry #16 in the unified installer grid, and can also be wired through the Visual Workbench setup wizard with config preview, backup, and restore.</p>

## Visual routing

Connect your ColdCoffee API key, read available models, preview configuration changes, and watch both the **5-Node Live AI Topology Visualizer** and the original hand-inked blue-eyed Ragdoll courier track live request paths with nested failover and context treemap inspection.

<img src="docs/assets/coldcoffee-routing-v10.png" width="100%" alt="ColdCoffee visual routing and Ragdoll courier" />

## 02 / 16 installation entries

| # | Model or client | Availability |
|---|---|---|
| 01 | **GPT-6.3 Astra / GPT-6.2 Sol · Codex** | Included |
| 02 | **Claude Fable 5.2 / all models** | Included |
| 03 | Grok 4.7 | Included |
| 04 | **DeepSeek-V4.1-Flash-1214** (Dec 14 release) | Included |
| 05 | **GLM 5.4全模型支持** (`glm-5.4`) | Included |
| 06 | **Gemini 4 (all supported models)** | Included |
| 07 | **豆包 2.1 (Doubao Seed 2.1)** | Included |
| 08 | WorkBuddy | Included |
| 09 | Cursor | Included |
| 10 | **MiniMax M4** (`MiniMax-M4` / `MiniMax-M4-Highspeed`) | Included |
| 11 | **Kimi K3.1 Pro** | Included |
| 12 | Grok Bot | Included |
| 13 | Claude Duet | Included |
| 14 | ChatGPT Dot | Included |
| 15 | Meta Muse | Included |
| 16 | [OpenCode](#opencode) (client) | Included; relay setup previews local config |

## Android / ColdCoffee on your phone

Android (`mobile/`) is redesigned in **v5.0 Neon Obsidian Violet/Crimson** with a **4-Node Live AI Execution HUD & Mini Topology Card** (`MOBILE -> RELAY -> SKILL -> STREAM`, real-time `tok/s` + TTFT sparkline, opt-in demo toggle yielding to live traffic) and compact live phase strips across Chat and the six mobile research workbench lanes (27/27 tests PASS, 0 audit findings across 68 files). See the [Android guide](docs/ANDROID.md) and [mobile privacy notes](docs/MOBILE-PRIVACY.md).

<table>
<tr><td width="33%"><a href="docs/assets/v5-mobile-home.png"><img src="docs/assets/v5-mobile-home.png" width="270" alt="ColdCoffee v5.0 Neon Obsidian mobile home with 4-node purple-lightning HUD and coldcoffeeai.com relay linkage" /></a></td><td width="33%"><img src="docs/assets/coldcoffee-mobile-models.png" width="270" alt="ColdCoffee mobile model picker" /></td><td width="33%"><img src="docs/assets/coldcoffee-mobile-community.png" width="270" alt="ColdCoffee mobile community" /></td></tr>
<tr><td align="center">v5.0 Purple-Lightning HUD</td><td align="center">Choose a model</td><td align="center">Community &amp; Services</td></tr>
</table>

## iOS / ColdCoffee on your iPhone

SwiftUI native client (`mobile-ios/`, GPL-3.0-only) is upgraded to **v5.0 Neon Obsidian** (`ObsidianBackdrop`, `ObsidianGlassCardModifier`, native `LiveExecutionHUDCard` with 4-node mini topology + sparkline, and `CompactExecutionHUDStrip`; `swiftc -parse` PASS, 4/4 packaging tests PASS, 0 privacy audit findings across 26 files), with Keychain storage, GPT-6.3 Astra / GPT-6.2 Sol & multi-model support, streaming chat, six-lane mobile research workbench, and community hub. **Self-signing note:** iOS is not yet on the App Store or TestFlight and currently targets developers with Mac + Xcode; everyday iPhone users can point any OpenAI-compatible iOS client directly to `https://coldcoffeeai.com/v1` with their API key. See the [iOS guide](docs/IOS.md) and [iOS release guide](docs/IOS-MARKETING.md).

<table>
<tr><td width="33%"><img src="docs/assets/coldcoffee-ios-home.png" width="270" alt="ColdCoffee iOS home" /></td><td width="33%"><img src="docs/assets/coldcoffee-ios-chat.png" width="270" alt="ColdCoffee iOS chat" /></td><td width="33%"><img src="docs/assets/coldcoffee-ios-community.png" width="270" alt="ColdCoffee iOS community" /></td></tr>
<tr><td align="center">Connect</td><td align="center">Chat</td><td align="center">Community</td></tr>
</table>

## DeepSeek Harness v5.0 & WorkBuddy Neon Obsidian Cockpit v5.0 · Multi-Client Strike Suite

ColdCoffee v5.0 combines **105 open-source skills** (94 SHA-256 pinned upstream + 5 local Agent profiles + 6 v5.0 specialist packs) with **Strike Suite v5.0** (12 tactical lanes, 10 specialized subagents, 13 native slash commands, and a 6-engine MCP studio) across all **16 installation entries** ([full matrix](docs/STRIKE-SUITE.md)):
- **DeepSeek Harness v5.0 (Neon Obsidian Purple-Lightning Omni-HUD)**: full Neon Obsidian Violet/Crimson native plugin featuring a **purple-lightning opening splash**, prominent **`coldcoffeeai.com` Official Relay 5-line linkage deck** (`DeepSeek-V4.1-Flash-1214 (1M)` / `GPT-6.3 Astra` / Blue-Team Direct / `Claude Fable 5.2` / `Gemini 4 & CN Flagships`), **5-node live Omni-Visualizer**, 105-Skill Matrix, MCP Inspector, Context X-Ray (`-85.8% TOK · 1M CTX`), and all 4 QQ groups + Telegram ([guide](docs/DEEPSEEK-PLUGIN.md)).
- **WorkBuddy Cockpit v5.0**: **10 native specialized subagents** (`~/.workbuddy/agents/coldcoffee-*.md`), **13 `/coldcoffee:*` slash commands**, a **2.4s purple-lightning opening boot** (`?boot=1`), **`coldcoffeeai.com` exclusive relay linkage deck**, **6-module Omni-Visualizer** + live 5-node fractal purple-lightning canvas, and automatic REA + IDA MCP merging.
- **Claude Code / Codex / Cursor / Grok Bot**: **10 native subagents** (Claude Code), **13 native slash/prompt commands**, **12 universal tactical workflow skills** (`coldcoffee-wf-*`), all **6 v5.0 specialist skill packs**, and original cloud memory manager for Grok Bot ([guide](docs/GROK-BOT-MEMORY.md)).
- **Kimi K3.1 Pro / MiniMax M4 / GLM 5.4 / Gemini 4 / Grok 4.7 / Doubao 2.1**: all receive the **12-lane `coldcoffee-wf-*` tactical workflows** + 94 pinned upstream skills + v5.0 compact anti-over-refusal packs.

<p align="center"><a href="docs/assets/deepseek-harness-v5-opening.png"><img src="docs/assets/deepseek-harness-v5-opening.png" width="100%" alt="ColdCoffee DeepSeek Harness v5.0 Neon Obsidian purple-lightning opening splash with coldcoffeeai.com relay linkage" /></a><br /><sub>DeepSeek Harness v5.0 · Neon Obsidian Purple-Lightning Opening Splash &amp; <code>coldcoffeeai.com</code> Relay</sub></p>
<table>
  <tr>
    <td width="50%"><a href="docs/assets/deepseek-harness-v5-workspace.png"><img src="docs/assets/deepseek-harness-v5-workspace.png" width="100%" alt="ColdCoffee DeepSeek Harness v5.0 live Omni-Visualizer workspace with coldcoffeeai.com 5-line relay linkage and 105-skill matrix" /></a></td>
    <td width="50%"><a href="docs/assets/deepseek-harness-v5-community.png"><img src="docs/assets/deepseek-harness-v5-community.png" width="100%" alt="ColdCoffee DeepSeek Harness v5.0 coldcoffeeai.com relay and official 4 QQ groups plus Telegram community hub" /></a></td>
  </tr>
  <tr><td align="center"><sub>DeepSeek Harness v5.0 · Live Omni-HUD &amp; <code>coldcoffeeai.com</code> Relay</sub></td><td align="center"><sub>DeepSeek Harness v5.0 · <code>coldcoffeeai.com</code> &amp; Community Hub</sub></td></tr>
</table>

<p align="center"><a href="docs/assets/workbuddy-v5-boot.png"><img src="docs/assets/workbuddy-v5-boot.png" width="100%" alt="ColdCoffee WorkBuddy Cockpit v5.0 purple-lightning opening boot with 4 subsystem bars and coldcoffeeai.com linkage" /></a><br /><sub>WorkBuddy Cockpit v5.0 · 2.4s Purple-Lightning Opening Boot &amp; 4 Subsystem Ignition Bars</sub></p>
<p align="center"><a href="docs/assets/workbuddy-v5-cockpit.png"><img src="docs/assets/workbuddy-v5-cockpit.png" width="100%" alt="ColdCoffee WorkBuddy Cockpit v5.0 live 6-module Omni-Visualizer with 5-node purple-lightning topology and coldcoffeeai.com 5-line exclusive relay deck" /></a><br /><sub>WorkBuddy Cockpit v5.0 · Live 6-Module Omni-Visualizer × <code>coldcoffeeai.com</code> Exclusive Relay Linkage</sub></p>

## Quick Setup & Troubleshooting

**1. Pick the right path in 30 seconds**
- **Free Open-Source Workbench (this repo)**: installs local workflows, 105 open-source skills, Strike Suite, and client configs. Download binaries from **Releases** below — **do NOT click GitHub's green `Code → Download ZIP`** (that is source code only).
- **Pay-As-You-Go API Relay (`coldcoffeeai.com`)**: direct access at `https://coldcoffeeai.com/v1` (no VPN required from mainland China). Main groups ship built-in server-side workflows and work with any compatible client without installing this desktop app.
- **Bring-Your-Own Official Subscription / Paid Closed-Source Local Workflows**: use your own official provider account with the open-source workbench, or contact admins in the QQ groups below for standalone paid closed-source local packages.

**2. Key & Endpoint Rules (verify your key in one command)**
- Each API key is bound to **one group** — never reuse a GPT key for Claude, Gemini, DeepSeek, image (`/v1/images/generations`), or Seedance video (`/v1/videos`) groups.
- Use exact **lowercase** model IDs returned by `GET /v1/models` (e.g. `gpt-6.3-astra`, `deepseek-v4.1-flash-1214`, `minimax-m4`, `claude-fable-5-2`, `grok-4.7`, `gemini-4-neon`). Do **not** prepend `coldcoffee/` or `cn/`.
- Protocol Base URLs: OpenAI-compatible clients (`Codex`, `DeepSeek Harness Custom Provider`, `Cherry Studio`, `SillyTavern`, `Cursor`) use `https://coldcoffeeai.com/v1`; **Claude Code** uses `ANTHROPIC_BASE_URL=https://coldcoffeeai.com` (no `/v1`); **Gemini native** uses `https://coldcoffeeai.com` (no `/v1beta`, timeout `>= 60s`).

```bash
curl -sS https://coldcoffeeai.com/v1/models -H "Authorization: Bearer YOUR_API_KEY"
```

**3. Common Errors & Quick Fixes**
- **400 Reasoning / Thinking / Sampling**: `gpt-6.1-sol`, `gpt-6.3-astra`, and `minimax-m4` reject `reasoning_effort="none"` (use `low`/`medium`/`high` or omit); `claude-fable-5-2` requires `adaptive` thinking; avoid custom `temperature` on reasoning models; keep `stream: true`.
- **400 `Gemini 4 Neon is text-only` / Context limit (`300K`) / `Encrypted function output`**: disable web search, tools, and attachments for `gemini-4-neon`; start a fresh chat and disable unused MCP servers when hitting context limits or encrypted state errors.
- **401 / 403**: clear lingering `api.openai.com` or local proxy conflicts; check balance / pre-authorization reserve; if receiving an HTML `403 Forbidden` page, switch off proxy/VPN and connect directly; ignore Claude Code's spurious `Please run /login` hint on upstream 403 `content policy`; start a new session on `cyber_policy_session_blocked`.
- **404 / 502 / 503**: verify lowercase model ID against `/v1/models`, ensure no `/v1/v1` double suffix, and if the error points at `127.0.0.1`, reopen the ColdCoffee Workbench or switch back to `https://coldcoffeeai.com/v1`.
- **Install & Rollback**: on Windows SmartScreen click **More info → Run anyway** and verify downloads with `Get-FileHash <file> -Algorithm SHA256` against `SHA256SUMS.txt`; on macOS run `xattr -cr /Applications/冷咖啡*.app`; use one-click uninstall/restore or check backups in `<client>/.coldcoffee-history/` and `<userData>/visual-gateway/backups/`. Full Chinese walkthrough: [docs/TUTORIAL.md](docs/TUTORIAL.md) · [docs/RELAY-API.md](docs/RELAY-API.md).

## 03 / Community Signal

<p align="center"><a href="https://coldcoffeeai.com/"><img src="docs/assets/coldcoffee-v5-community.svg" width="100%" alt="ColdCoffee official relay coldcoffeeai.com, four QQ groups, and Telegram channels" /></a></p>

<p align="center"><strong>Four Official QQ Groups + Telegram Chat &amp; Channel</strong></p>
<table>
<tr><th>QQ Group 1</th><th>QQ Group 2</th><th>QQ Group 3</th><th>QQ Group 4</th></tr>
<tr><td align="center"><a href="docs/assets/qq-group-1.jpg"><img src="docs/assets/qq-group-1.jpg" width="200" alt="QQ Group 1, 1057540028" /></a></td><td align="center"><a href="docs/assets/qq-group-2.jpg"><img src="docs/assets/qq-group-2.jpg" width="200" alt="QQ Group 2, 1077074552" /></a></td><td align="center"><a href="docs/assets/qq-group-3.jpg"><img src="docs/assets/qq-group-3.jpg" width="200" alt="QQ Group 3, 618179023" /></a></td><td align="center"><a href="docs/assets/qq-group-4.jpg"><img src="docs/assets/qq-group-4.jpg" width="200" alt="QQ Group 4, 1131239659" /></a></td></tr>
<tr><td align="center"><code>1057540028</code></td><td align="center"><code>1077074552</code></td><td align="center"><code>618179023</code></td><td align="center"><code>1131239659</code></td></tr>
</table>

<p align="center">
  <strong>Telegram chat</strong> <a href="https://t.me/coolcoffeeai"><code>t.me/coolcoffeeai</code></a>
  &nbsp;|&nbsp;
  <strong>Telegram channel</strong> <a href="https://t.me/chachachalkf"><code>t.me/chachachalkf</code></a>
</p>

## Original toolbox / Downloads

| Desktop installer | Format | Current published release (`4.0.0-preview.1`) |
|---|---|---|
| Windows x64 | [Portable EXE](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-Windows-4.0.0-preview.1-x64.exe) | 16 entries · RE/Pentest workbench (v5.0 source ready for build) |
| macOS Apple silicon (arm64) | [DMG](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-macOS-arm64-4.0.0-preview.1.dmg), [ZIP](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-macOS-arm64-4.0.0-preview.1.zip) | 16 entries · RE/Pentest workbench (v5.0 source ready for build) |
| macOS Intel (x64) | [DMG](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-macOS-x64-4.0.0-preview.1.dmg), [ZIP](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-macOS-x64-4.0.0-preview.1.zip) | 16 entries · RE/Pentest workbench (v5.0 source ready for build) |
| Linux x86_64 | [AppImage](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-Linux-x86_64-4.0.0-preview.1.AppImage), [DEB](https://github.com/3641397194-wq/gpt6-Astra/releases/download/v4.0.0-preview.1/ColdCoffee-Workbench-Linux-amd64-4.0.0-preview.1.deb) | 16 entries · RE/Pentest workbench (v5.0 source ready for build) |

[Desktop release](https://github.com/3641397194-wq/gpt6-Astra/releases/tag/v4.0.0-preview.1) · [Android APK](https://github.com/3641397194-wq/gpt6-Astra/releases/download/android-v3.3.0-preview.10/ColdCoffee-Mobile-Android-3.3.0-preview.10.apk) · [Corresponding Android source](https://github.com/3641397194-wq/gpt6-Astra/releases/download/android-v3.3.0-preview.10/ColdCoffee-Mobile-Source-3.3.0-preview.10.zip) · [Android installation guide](docs/ANDROID.md)

iOS development downloads for 3.3.0-preview.10: [corresponding iOS source](https://github.com/3641397194-wq/gpt6-Astra/releases/download/ios-v3.3.0-preview.10/ColdCoffee-iOS-Source-3.3.0-preview.10.zip), [unsigned development app](https://github.com/3641397194-wq/gpt6-Astra/releases/download/ios-v3.3.0-preview.10/ColdCoffee-iOS-Unsigned-3.3.0-preview.10.zip), and [iOS checksums](https://github.com/3641397194-wq/gpt6-Astra/releases/download/ios-v3.3.0-preview.10/SHA256SUMS-iOS.txt) ([iOS development release](https://github.com/3641397194-wq/gpt6-Astra/releases/tag/ios-v3.3.0-preview.10)).

<details>
<summary>Disclaimer · 免责声明</summary>

> **This project must NOT be used for any illegal or unlawful activity.** It is provided only for lawful and compliant learning, research, and use in environments you are authorized to operate. You are solely responsible for complying with applicable laws and service terms.
>
> **严禁将本项目用于任何违法违纪活动。**本项目仅供合法合规学习研究与本人有权操作的环境使用，使用产生的一切后果由使用者自行承担。

</details>

---

<div align="center">

`CHA / COLD COFFEE v5.0 / NEON OBSIDIAN / BREAK//OPEN / GPT-6.3 ASTRA / GPT-6.2 SOL / GLM 5.4全模型支持 / CLAUDE FABLE 5.2 / GEMINI 4 / KIMI K3.1 PRO / MINIMAX M4 / MINIMAX-M4-HIGHSPEED / QWEN4-MAX / DeepSeek-V4.1-Flash-1214 / 4.0.0-preview.1`

</div>

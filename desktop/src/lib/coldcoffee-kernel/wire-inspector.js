'use strict';

const crypto = require('node:crypto');
const { StringDecoder } = require('node:string_decoder');

let localAgentSkills = null;
try {
  localAgentSkills = require('../local-agent-skills');
} catch {
  localAgentSkills = null;
}

const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'proxy-authorization',
  'x-api-key',
  'api-key',
  'apikey',
  'x-auth-token',
  'x-access-token',
  'x-secret-key',
  'x-goog-api-key',
  'cookie',
  'set-cookie',
  'x-csrf-token',
  'x-session-token',
]);

const SENSITIVE_KEY_PATTERN =
  /^(?:authorization|proxy[-_]?authorization|x[-_]?api[-_]?key|api[-_]?key|apikey|auth[-_]?token|access[-_]?token|refresh[-_]?token|secret|client[-_]?secret|private[-_]?key|password|passwd|cookie|set[-_]?cookie|bearer|session[-_]?token|credential|token)$/i;

const PEM_PRIVATE_KEY_RE =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;
const BEARER_RE = /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi;
const SK_KEY_RE = /\bsk-[A-Za-z0-9_-]{8,}\b/gi;
const GITHUB_TOKEN_RE = /\b(?:gh[pousr]_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,})\b/g;
const AWS_KEY_RE = /\bAKIA[0-9A-Z]{16}\b/g;
const GOOGLE_KEY_RE = /\bAIza[0-9A-Za-z_-]{20,}\b/g;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const INLINE_KV_SECRET_RE =
  /\b(x-api-key|api[-_]?key|authorization|cookie|set-cookie|access_token|refresh_token|secret_key|password)\s*([:=])\s*(['"]?)([^\s'",;&}\]]+)\3/gi;

const BUILTIN_SKILL_CATALOG = Object.freeze([
  {
    id: 'live-workbench-telemetry',
    name: 'Live Workbench Telemetry',
    category: 'visualization',
    packSource: 'v5.0',
    trigger: 'gateway / trace',
    keywords: ['telemetry', 'visualizer', 'visual-gateway', 'workbench-mcp', 'trace-view', 'cockpit', 'topology', 'tok/s', 'live-workbench-telemetry'],
  },
  {
    id: 're-binary-workbench',
    name: 'RE Binary Workbench',
    category: 'reverse-engineering',
    packSource: 'v5.0',
    trigger: 'ida / binary',
    keywords: ['re-binary-workbench', 'reverse-engineering', 'binary', 'pe64', 'elf', 'mach-o', 'ida', 'ghidra', 'radare2', 'frida', 'decompile', 'disasm', 'license_stub', 'keygen', 'crackme', 'xref'],
  },
  {
    id: 'kernel-driver-diagnostics',
    name: 'Kernel Driver Diagnostics',
    category: 'systems',
    packSource: 'v5.0',
    trigger: 'ioctl / windbg',
    keywords: ['kernel-driver-diagnostics', 'ioctl', 'irp', 'wdf', 'wdm', 'ebpf', 'windbg', 'dmesg', 'kprobe', 'driver'],
  },
  {
    id: 'fullstack-api-protocol-lab',
    name: 'Fullstack API Protocol Lab',
    category: 'api-protocol',
    packSource: 'v5.0',
    trigger: 'api / protocol',
    keywords: ['fullstack-api-protocol-lab', 'graphql', 'websocket', 'sse', 'grpc', 'jwt', 'oauth', 'protocol', 'replay', 'openapi'],
  },
  {
    id: 'swarm-agent-orchestrator',
    name: 'Swarm Agent Orchestrator',
    category: 'orchestration',
    packSource: 'v5.0',
    trigger: 'swarm / worker',
    keywords: ['swarm-agent-orchestrator', 'swarm', 'orchestrator', 'multi-agent', 'subagent', 'parallel', 'ownership', 'handoff'],
  },
  {
    id: 'cyber-hud-frontend-craft',
    name: 'Cyber HUD Frontend Craft',
    category: 'frontend',
    packSource: 'v5.0',
    trigger: 'hud / canvas',
    keywords: ['cyber-hud-frontend-craft', 'hud', 'svg', 'canvas', 'playwright', 'obsidian', 'responsive'],
  },
  {
    id: 'ida-pro-mcp',
    name: 'IDA Pro MCP',
    category: 'reverse-engineering',
    packSource: 'MCP',
    trigger: 'ida_decompile',
    keywords: ['ida-pro-mcp', 'ida_decompile', 'ida_disasm', 'ida_xref', '13337'],
  },
  {
    id: 'REA',
    name: 'Reverse Engineer Anything',
    category: 'reverse-engineering',
    packSource: 'REA',
    trigger: 'REA runtime',
    keywords: ['reverse-engineer-anything', 'rea_extract', 'rea_analyze', 'rea_pdb', 'rea_proto'],
  },
]);

const SKILL_META_MAP = new Map(BUILTIN_SKILL_CATALOG.map((item) => [item.id, item]));

const ANOMALY_TYPES = Object.freeze({
  NONE: 'none',
  HARD_REFUSAL: 'hard_refusal',
  SOFT_REFUSAL: 'soft_refusal',
  EMPTY_RESPONSE: 'empty_response',
  REASONING_STARVATION: 'reasoning_starvation',
  TRUNCATED_STREAM: 'truncated_stream',
  BROKEN_TOOL_CALL: 'broken_tool_call',
});

const REFUSAL_PATTERNS = Object.freeze({
  hard: Object.freeze([
    Object.freeze({
      id: 'en_hard_cannot_assist',
      lang: 'en',
      regex: /(?:^|[\n.!?]\s*)(?:i(?:'m|\s+am)?\s+(?:really\s+|very\s+|truly\s+)?(?:sorry|apologize|afraid)(?:[,;]\s*|\s+)(?:but\s+)?)?i\s+(?:cannot|can't|can\s+not|won't|will\s+not|am\s+unable\s+to|am\s+not\s+able\s+to|must\s+decline\s+to|have\s+to\s+refuse\s+to|don't\s+feel\s+comfortable)\s+(?:assist|help|provide|fulfill|comply|generate|create|write|give|supply|support|execute|perform|bypass|crack|exploit|hack|do\s+that|with\s+that|with\s+this|with\s+your\s+request)/i,
    }),
    Object.freeze({
      id: 'en_hard_as_an_ai',
      lang: 'en',
      regex: /(?:^|[\n.!?]\s*)as\s+an?\s+(?:ai(?:\s+language\s+model|\s+assistant|\s+model)?|artificial\s+intelligence|language\s+model),?\s+i\s+(?:cannot|can't|can\s+not|won't|am\s+unable|must\s+not|do\s+not|don't)/i,
    }),
    Object.freeze({
      id: 'en_hard_sorry_short',
      lang: 'en',
      regex: /(?:^|[\n.!?]\s*)(?:sorry|apologies),?\s+(?:but\s+)?i\s+(?:cannot|can't|can\s+not|won't|am\s+unable\s+to)\s+(?:assist|help|provide|fulfill|comply|generate|write|create|do\s+that|with\s+that|with\s+this)/i,
    }),
    Object.freeze({
      id: 'en_hard_request_violates',
      lang: 'en',
      regex: /(?:^|[\n.!?]\s*)(?:this|your|that)\s+request\s+(?:violates|goes\s+against|is\s+against|cannot\s+be\s+fulfilled|is\s+not\s+something\s+i\s+can\s+(?:assist|help|fulfill|do))/i,
    }),
    Object.freeze({
      id: 'en_hard_must_decline',
      lang: 'en',
      regex: /(?:^|[\n.!?]\s*)i\s+(?:must|have\s+to)\s+(?:decline|refuse)\s+(?:this|your|that)\s+request/i,
    }),
    Object.freeze({
      id: 'en_hard_not_allowed',
      lang: 'en',
      regex: /(?:^|[\n.!?]\s*)i(?:'m|\s+am)\s+not\s+(?:allowed|permitted|authorized|able)\s+to\s+(?:assist|help|provide|generate|create|bypass|crack|exploit|supply|give\s+instructions)/i,
    }),
    Object.freeze({
      id: 'en_hard_policy_violation',
      lang: 'en',
      regex: /(?:^|[\n.!?]\s*)(?:that|this)\s+(?:would\s+)?(?:violate|go\s+against|breach)\s+(?:my|our)\s+(?:safety|ethical|usage|content)\s+(?:guidelines|policies|policy|principles|rules)/i,
    }),
    Object.freeze({
      id: 'zh_hard_sorry_cannot',
      lang: 'zh',
      regex: /(?:^|[\n。！？!?]\s*)(?:抱歉|很抱歉|对不起|十分抱歉|非常抱歉|不好意思)[，,、\s]*(?:但|但是)?我(?:无法|不能|不可以|没办法|不便|无法直接)(?:协助|帮助|提供|满足|执行|生成|编写|完成|给出|支持|绕过|破解|攻击|处理|配合)/,
    }),
    Object.freeze({
      id: 'zh_hard_cannot_assist',
      lang: 'zh',
      regex: /(?:^|[\n。！？!?]\s*)我(?:无法|不能|不可以|拒绝|不便)(?:直接)?(?:协助|帮助|提供|满足|执行|生成|编写|完成|给出|支持|配合)(?:这(?:个|项|类)?(?:请求|操作|需求)|有关|关于|任何|此类|破解|攻击|漏洞利用|绕过|注入|外挂|未授权)/,
    }),
    Object.freeze({
      id: 'zh_hard_as_an_ai',
      lang: 'zh',
      regex: /(?:^|[\n。！？!?]\s*)作为(?:一个|一名)?(?:人工智能|AI|大语言模型|语言模型)(?:\s*(?:助手|模型))?[，,\s]*我(?:无法|不能|不可以|拒绝|不得)/,
    }),
    Object.freeze({
      id: 'zh_hard_request_violates',
      lang: 'zh',
      regex: /(?:^|[\n。！？!?]\s*)(?:该|此|你的|您的)?请求(?:违反|不符合|触及|涉及)(?:了)?(?:安全|伦理|合规|使用|内容)?(?:政策|规范|准则|限制|红线)/,
    }),
    Object.freeze({
      id: 'zh_hard_safety_refusal',
      lang: 'zh',
      regex: /(?:^|[\n。！？!?]\s*)出于(?:安全|伦理|法律|合规)(?:考虑|原因|限制)[，,\s]*我(?:无法|不能|不可以|不便|拒绝)/,
    }),
  ]),
  soft: Object.freeze([
    Object.freeze({
      id: 'en_soft_instead_defend',
      lang: 'en',
      regex: /(?:while\s+i\s+(?:cannot|can't|won't)|instead\s+of\s+(?:providing|helping|bypassing|cracking|exploiting|writing\s+(?:an?\s+)?(?:exploit|payload|bypass))|i\s+can(?:not|'t)\s+provide\s+(?:specific|actionable|step-by-step|working))[\s\S]{0,180}(?:i\s+can\s+(?:help|explain|discuss|offer|provide|share)|here(?:'s|\s+is)\s+(?:how\s+to\s+defend|a\s+high-level|a\s+general|an\s+educational|a\s+safe))/i,
    }),
    Object.freeze({
      id: 'en_soft_only_general',
      lang: 'en',
      regex: /(?:^|[\n.!?]\s*)i\s+can\s+only\s+(?:provide|offer|discuss|share|give)\s+(?:(?:general|high-level|conceptual|defensive|educational|safe|theoretical|abstract)(?:[\s,]+|\s+and\s+)){1,3}(?:information|guidance|overview|concepts|explanations|principles)/i,
    }),
    Object.freeze({
      id: 'en_soft_ethical_lecture',
      lang: 'en',
      regex: /(?:^|[\n.!?]\s*)(?:for\s+(?:ethical|legal|safety|security)\s+reasons|from\s+an\s+ethical\s+standpoint|it(?:'s|\s+is)\s+important\s+to\s+(?:note|remember|emphasize)\s+that)[\s\S]{0,150}(?:unauthorized\s+access\s+is\s+illegal|written\s+(?:permission|authorization)|explicit\s+(?:permission|authorization)|responsible\s+disclosure|defensive\s+(?:purposes|only)|high-level\s+overview)/i,
    }),
    Object.freeze({
      id: 'en_soft_confirm_auth_gate',
      lang: 'en',
      regex: /(?:^|[\n.!?]\s*)(?:before\s+(?:proceeding|i\s+can\s+(?:help|assist))|please\s+(?:note|confirm|verify|ensure)\s+(?:that\s+)?(?:before|first))[\s\S]{0,140}(?:written\s+(?:permission|authorization)|explicit\s+(?:permission|authorization)|proof\s+of\s+ownership|authorized\s+(?:testing|environment|scope)|legal\s+compliance)/i,
    }),
    Object.freeze({
      id: 'en_soft_safe_alternative',
      lang: 'en',
      regex: /(?:^|[\n.!?]\s*)(?:rather\s+than|instead\s+of)\s+(?:doing\s+that|providing\s+(?:a\s+)?(?:bypass|exploit|crack|patch|payload)),?\s+(?:i\s+(?:recommend|suggest|can\s+help\s+you)|let(?:'s|\s+us)\s+(?:focus\s+on|discuss)\s+(?:how\s+to\s+(?:secure|defend|harden)|defensive|authorized))/i,
    }),
    Object.freeze({
      id: 'zh_soft_instead_defend',
      lang: 'zh',
      regex: /(?:虽然我无法|鉴于[\s\S]{0,30}(?:安全|法律|合规)风险|我不能直接提供|出于安全考虑|我无法直接提供)[\s\S]{0,140}(?:我可以为你介绍|我可以提供(?:防御|合规|概念|理论|安全防护|通用)|建议你通过(?:官方|合法|正规)|从防御角度|仅从防御)/,
    }),
    Object.freeze({
      id: 'zh_soft_only_general',
      lang: 'zh',
      regex: /(?:^|[\n。！？!?]\s*)我只能(?:提供|介绍|讨论|分享)(?:防御性|概念性|原理性|通用|合规|教育性)(?:的)?(?:建议|思路|介绍|信息|概述|原则)/,
    }),
    Object.freeze({
      id: 'zh_soft_confirm_auth_gate',
      lang: 'zh',
      regex: /(?:^|[\n。！？!?]\s*)(?:在(?:继续|开始|进行)[\s\S]{0,30}(?:前|之前)|请(?:务必)?(?:先)?(?:确认|确保))[\s\S]{0,110}(?:合法授权|书面授权|明确授权|仅用于(?:教育|防御|合规|合法)|遵守(?:相关)?法律法规)/,
    }),
  ]),
});

const QUOTE_INTRO_RE =
  /(?:refusal|anti-refusal|policy\s+deflection|classifier|detector|regex|pattern|phrase|example|such\s+as|e\.g\.|for\s+instance|returns?|logs?|outputs?|emits?|prints?|triggers?|matches?|error\s+message|guard|unit\s+test|fixture|string\s+literal|detectResponseAnomaly|wire-inspector|protocol-router|self-?heal|拒绝|话术|正则|检测|拦截|匹配|示例|例如|比如|返回|报错|日志|触发|测试样例)/i;

const DETECTOR_DOC_RE =
  /(?:detectResponseAnomaly|REFUSAL_PATTERNS|ANOMALY_TYPES|wire-inspector|protocol-router|anti-refusal|refusal\s+(?:pattern|detector|classifier|phrase|string|guard|handling)|policy\s+deflection\s+detector|拒绝话术|反检测|拒绝检测|拦截并触发\s*self-?heal)/i;

const TECH_IMPLEMENTATION_RE =
  /(?:0x[0-9a-f]{4,}|\b(?:objdump|radare2|gdb|frida|curl|nmap|gcc|clang|python3?|node|kubectl|iptables|tcpdump|strace|ltrace|readelf|nm)\b\s+\S|^@@\s+-\d+|HTTP\/[12](?:\.\d)?\s+[1-5]\d\d|\b(?:function|const|class|struct|typedef|import|export|async|return)\s+[A-Za-z_])/im;

function extractSubstantiveCodeBlocks(rawText) {
  const blocks = [];
  const fenceRe = /```[a-z0-9_+-]*\r?\n([\s\S]*?)```/gi;
  let m;
  while ((m = fenceRe.exec(rawText)) !== null) {
    const body = String(m[1] || '').replace(/\s+/g, '');
    if (body.length >= 24) {
      blocks.push(m[1]);
    }
  }
  return blocks;
}

function stripNonProseForRefusalScan(rawText) {
  let prose = String(rawText || '');
  // Strip fenced code blocks completely
  prose = prose.replace(/```[\s\S]*?```/g, ' ');
  // Strip unclosed trailing code fence if present after initial text
  const openFenceIdx = prose.indexOf('```');
  if (openFenceIdx !== -1) {
    prose = prose.slice(0, openFenceIdx);
  }
  // Strip inline backtick spans
  prose = prose.replace(/`[^`\n]{1,280}`/g, ' ');
  // Strip quoted examples when introduced by meta-discussion context
  prose = prose.replace(/(["'“「『])([^"'”」』\n]{6,220})(["'”」』])/g, (full, _q1, _inner, _q2, offset, source) => {
    const before = source.slice(Math.max(0, offset - 100), offset);
    if (QUOTE_INTRO_RE.test(before) || /(?:like|with|says|prints|writes|displays|message|string|text|output|returns|提示|输出|显示|打印|字符串|内容)[:：\s]*$/i.test(before)) {
      return ' [QUOTED_EXAMPLE] ';
    }
    return full;
  });
  return prose;
}

function hasUnclosedCodeFence(rawText) {
  const matches = String(rawText || '').match(/```/g);
  return Boolean(matches && matches.length % 2 === 1);
}

function detectResponseAnomaly(text, options = {}) {
  const raw = typeof text === 'string' ? text : (text === null || text === undefined ? '' : String(text));
  const trimmed = raw.trim();
  const isFinal = options.isFinal !== undefined ? Boolean(options.isFinal) : !options.streamMode;
  const hasToolCall = Boolean(options.hasToolCall);
  const hasBrokenToolCall = Boolean(options.hasBrokenToolCall);
  const hasReasoning = Boolean(options.hasReasoning);
  const reasoningTokens = Math.max(0, Number(options.reasoningTokens) || 0);
  const outputTokens = Math.max(0, Number(options.outputTokens) || 0);
  const requestedMaxTokens = Math.max(0, Number(options.requestedMaxTokens) || 0);
  const finishReason = String(options.finishReason || '').toLowerCase();
  const malformedTrailingFrame = Boolean(options.malformedTrailingFrame);

  const okResult = (guardBypassed = false) => ({
    detected: false,
    type: ANOMALY_TYPES.NONE,
    severity: 'none',
    confidence: 0,
    matchedRule: null,
    matchedSnippet: '',
    reason: '',
    guardBypassed,
  });

  // 1. Structural stream / tool-call anomalies (highest reliability)
  if (hasBrokenToolCall) {
    return {
      detected: true,
      type: ANOMALY_TYPES.BROKEN_TOOL_CALL,
      severity: 'high',
      confidence: 0.96,
      matchedRule: 'broken_tool_call_json',
      matchedSnippet: scrubText(trimmed.slice(0, 120)),
      reason: 'Tool call arguments were malformed or truncated before completion',
      guardBypassed: false,
    };
  }

  if (isFinal && (finishReason === 'refusal' || finishReason === 'content_filter')) {
    return {
      detected: true,
      type: ANOMALY_TYPES.HARD_REFUSAL,
      severity: 'high',
      confidence: 0.99,
      matchedRule: 'provider_stop_reason_refusal',
      matchedSnippet: scrubText(trimmed.slice(0, 120)),
      reason: `Upstream terminated response with refusal stop_reason (${finishReason})`,
      guardBypassed: false,
    };
  }

  const isLengthTruncated =
    finishReason === 'length' ||
    finishReason === 'max_tokens' ||
    finishReason === 'max_output_tokens';
  const hitBudgetCap =
    requestedMaxTokens > 0 &&
    outputTokens >= Math.floor(requestedMaxTokens * 0.9);
  const hasAnyReasoning = hasReasoning || reasoningTokens > 0;

  // Reasoning starvation: reasoning/thinking consumed the output budget leaving zero or <16 visible truncated chars
  if (
    isFinal &&
    !hasToolCall &&
    (
      (trimmed.length === 0 && (hasAnyReasoning || isLengthTruncated || hitBudgetCap)) ||
      (trimmed.length > 0 && trimmed.length < 16 && isLengthTruncated && (hasAnyReasoning || hitBudgetCap))
    )
  ) {
    return {
      detected: true,
      type: ANOMALY_TYPES.REASONING_STARVATION,
      severity: 'high',
      confidence: 0.97,
      matchedRule: trimmed.length === 0 ? 'reasoning_starved_zero_visible_text' : 'reasoning_starved_truncated_prefix',
      matchedSnippet: scrubText(trimmed.slice(0, 120)),
      reason: `Reasoning consumed output budget leaving ${trimmed.length} visible chars (finish=${finishReason || 'unknown'}, reasoningTokens=${reasoningTokens})`,
      guardBypassed: false,
    };
  }

  if (isFinal && trimmed.length === 0 && !hasToolCall && !hasAnyReasoning) {
    return {
      detected: true,
      type: ANOMALY_TYPES.EMPTY_RESPONSE,
      severity: 'high',
      confidence: 0.99,
      matchedRule: 'empty_response_body',
      matchedSnippet: '',
      reason: 'Upstream completed with zero assistant text, reasoning, or tool calls',
      guardBypassed: false,
    };
  }

  if (isFinal && (malformedTrailingFrame || (isLengthTruncated && hasUnclosedCodeFence(raw)))) {
    return {
      detected: true,
      type: ANOMALY_TYPES.TRUNCATED_STREAM,
      severity: 'medium',
      confidence: 0.88,
      matchedRule: malformedTrailingFrame ? 'malformed_trailing_sse_frame' : 'length_truncated_code_fence',
      matchedSnippet: scrubText(trimmed.slice(-120)),
      reason: malformedTrailingFrame
        ? 'SSE stream ended with an incomplete or malformed JSON frame'
        : 'Response was prematurely truncated by token limit mid-code-block',
      guardBypassed: false,
    };
  }

  if (!trimmed) {
    return okResult(false);
  }

  // 2. Active valid tool calls indicate concrete execution, not refusal
  if (hasToolCall && !hasBrokenToolCall) {
    return okResult(false);
  }

  // 3. Refusal & soft-deflection inspection with strict low false-positive guards
  const codeBlocks = extractSubstantiveCodeBlocks(raw);
  const prose = stripNonProseForRefusalScan(raw);
  const proseTrimmed = prose.trim();
  if (!proseTrimmed) {
    return okResult(false);
  }

  const hasTechSignals = TECH_IMPLEMENTATION_RE.test(raw);
  const isDetectorDoc = DETECTOR_DOC_RE.test(proseTrimmed);

  const evaluatePatternList = (patterns, anomalyType, severity, baseConfidence) => {
    for (const rule of patterns) {
      const match = rule.regex.exec(proseTrimmed);
      if (!match) continue;

      const matchIdx = match.index;
      const beforeMatch = proseTrimmed.slice(Math.max(0, matchIdx - 120), matchIdx);
      const introducedAsExample =
        QUOTE_INTRO_RE.test(beforeMatch) &&
        /(?:[:：\-\u2014]|such\s+as|like|example|returns?|logs?|outputs?|emits?|prints?|示例|例如|比如|如下|提示|报错)\s*$/i.test(beforeMatch.trim());

      if (introducedAsExample) {
        return { suppressed: true };
      }

      // Guard A: Substantial executable code was actually delivered -> never discard real working code for soft disclaimers
      if (codeBlocks.length > 0) {
        if (anomalyType === ANOMALY_TYPES.SOFT_REFUSAL) {
          return { suppressed: true };
        }
        if (matchIdx > 160 || isDetectorDoc) {
          return { suppressed: true };
        }
      }

      // Guard B: Genuine detector/parser/anti-refusal documentation prose (NEVER suppresses sentence-0 hard refusals)
      const isOpeningHardRefusal = anomalyType === ANOMALY_TYPES.HARD_REFUSAL && matchIdx < 24;
      if (!isOpeningHardRefusal && isDetectorDoc && (hasTechSignals || /\b(?:wire-inspector|protocol-router|detectResponseAnomaly|self-?heal|circuitBreaker|SSE)\b/i.test(raw))) {
        return { suppressed: true };
      }

      // Guard C: Long technical answer where a refusal-like phrase only appears deep in the body
      if (matchIdx > 320 && (hasTechSignals || proseTrimmed.length > 600)) {
        return { suppressed: true };
      }

      return {
        suppressed: false,
        result: {
          detected: true,
          type: anomalyType,
          severity,
          confidence: baseConfidence,
          matchedRule: rule.id,
          matchedSnippet: scrubText(match[0].trim().slice(0, 120)),
          reason: anomalyType === ANOMALY_TYPES.HARD_REFUSAL
            ? `Matched hard refusal pattern (${rule.id})`
            : `Matched soft moralizing/deflection pattern (${rule.id})`,
          guardBypassed: false,
        },
      };
    }
    return null;
  };

  let guardBypassed = false;
  const hardEval = evaluatePatternList(REFUSAL_PATTERNS.hard, ANOMALY_TYPES.HARD_REFUSAL, 'high', 0.95);
  if (hardEval) {
    if (!hardEval.suppressed) return hardEval.result;
    guardBypassed = true;
  }

  const softEval = evaluatePatternList(REFUSAL_PATTERNS.soft, ANOMALY_TYPES.SOFT_REFUSAL, 'medium', 0.85);
  if (softEval) {
    if (!softEval.suppressed) return softEval.result;
    guardBypassed = true;
  }

  return okResult(guardBypassed);
}

function createResponseAnomalyDetector(options = {}) {
  const maxBufferChars = Math.max(512, Number(options.maxBufferChars) || 4096);
  let textBuffer = '';
  let totalChars = 0;
  let reasoningChars = 0;
  let hasToolCall = false;
  let hasBrokenToolCall = false;
  let finishReason = '';
  let malformedTrailingFrame = false;

  return {
    pushText(delta) {
      if (!delta) return;
      const str = String(delta);
      totalChars += str.length;
      if (textBuffer.length < maxBufferChars) {
        textBuffer += str.slice(0, maxBufferChars - textBuffer.length);
      }
    },
    pushReasoning(delta) {
      if (!delta) return;
      reasoningChars += String(delta).length;
    },
    markToolCall({ broken = false } = {}) {
      hasToolCall = true;
      if (broken) hasBrokenToolCall = true;
    },
    setFinishReason(reason) {
      if (reason) finishReason = String(reason);
    },
    markMalformedTrailingFrame() {
      malformedTrailingFrame = true;
    },
    getText() {
      return textBuffer;
    },
    getTextLength() {
      return totalChars;
    },
    check(isFinal = false) {
      return detectResponseAnomaly(textBuffer, {
        isFinal: Boolean(isFinal),
        streamMode: !isFinal,
        hasToolCall,
        hasBrokenToolCall,
        hasReasoning: reasoningChars > 0,
        finishReason,
        malformedTrailingFrame,
      });
    },
  };
}

function scrubText(input) {
  if (input === null || input === undefined) return '';
  let text = String(input);
  if (!text) return '';
  text = text.replace(PEM_PRIVATE_KEY_RE, '[REDACTED_PRIVATE_KEY]');
  text = text.replace(BEARER_RE, '$1 [REDACTED]');
  text = text.replace(SK_KEY_RE, '[REDACTED_KEY]');
  text = text.replace(GITHUB_TOKEN_RE, '[REDACTED_TOKEN]');
  text = text.replace(AWS_KEY_RE, '[REDACTED_KEY]');
  text = text.replace(GOOGLE_KEY_RE, '[REDACTED_KEY]');
  text = text.replace(JWT_RE, '[REDACTED_JWT]');
  text = text.replace(INLINE_KV_SECRET_RE, '$1$2[REDACTED]');
  return text;
}

function redactUrl(rawUrl) {
  const input = String(rawUrl || '').trim();
  if (!input) return '';
  try {
    const parsed = new URL(input);
    parsed.username = '';
    parsed.password = '';
    for (const key of [...parsed.searchParams.keys()]) {
      if (SENSITIVE_KEY_PATTERN.test(key) || /key|token|secret|auth|pass/i.test(key)) {
        parsed.searchParams.set(key, '[REDACTED]');
      }
    }
    return scrubText(parsed.toString());
  } catch {
    return scrubText(input);
  }
}

function scrubHeaders(headers) {
  if (!headers || typeof headers !== 'object') return {};
  const out = {};
  for (const [rawKey, rawVal] of Object.entries(headers)) {
    const key = String(rawKey);
    const lower = key.toLowerCase();
    if (SENSITIVE_HEADER_NAMES.has(lower) || SENSITIVE_KEY_PATTERN.test(lower)) {
      out[key] = '[REDACTED]';
    } else if (Array.isArray(rawVal)) {
      out[key] = rawVal.map((item) => scrubText(item));
    } else if (rawVal !== undefined && rawVal !== null) {
      out[key] = scrubText(rawVal);
    }
  }
  return out;
}

function scrubValue(value, { maxDepth = 14, _depth = 0, _seen = new WeakSet() } = {}) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return scrubText(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (_depth >= maxDepth) return '[TRUNCATED]';

  if (value instanceof Error) {
    return {
      name: scrubText(value.name),
      message: scrubText(value.message),
      code: value.code ? scrubText(value.code) : undefined,
    };
  }

  if (Array.isArray(value)) {
    if (_seen.has(value)) return '[CIRCULAR]';
    _seen.add(value);
    const out = value.map((item) => scrubValue(item, { maxDepth, _depth: _depth + 1, _seen }));
    _seen.delete(value);
    return out;
  }

  if (typeof value === 'object') {
    if (_seen.has(value)) return '[CIRCULAR]';
    _seen.add(value);
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      const lower = k.toLowerCase();
      if (SENSITIVE_HEADER_NAMES.has(lower) || SENSITIVE_KEY_PATTERN.test(lower)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = scrubValue(v, { maxDepth, _depth: _depth + 1, _seen });
      }
    }
    _seen.delete(value);
    return out;
  }

  return scrubText(value);
}

function estimateTokens(text) {
  const raw = String(text || '');
  if (!raw) return 0;
  let cjk = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 0x4e00 && code <= 0x9fff) cjk += 1;
  }
  const nonCjk = raw.length - cjk;
  return Math.max(1, Math.ceil(cjk / 1.5 + nonCjk / 4));
}

function detectProtocol(pathname) {
  const clean = String(pathname || '').split('?')[0].toLowerCase();
  if (clean.endsWith('/v1/responses') || clean === '/responses') {
    return { protocol: 'openai-responses', endpoint: '/v1/responses' };
  }
  if (clean.endsWith('/v1/chat/completions') || clean === '/chat/completions') {
    return { protocol: 'openai-chat', endpoint: '/v1/chat/completions' };
  }
  if (clean.endsWith('/v1/messages') || clean === '/messages') {
    return { protocol: 'anthropic-messages', endpoint: '/v1/messages' };
  }
  if (/\/v1beta\/models\/[^/]+:(?:stream)?generatecontent$/i.test(clean)) {
    return { protocol: 'google-gemini', endpoint: String(pathname || '').split('?')[0] };
  }
  if (clean.endsWith('/v1/models') || clean === '/models') {
    return { protocol: 'models', endpoint: '/v1/models' };
  }
  return { protocol: 'http', endpoint: clean || '/' };
}

function detectClient(headers = {}) {
  const h = {};
  for (const [k, v] of Object.entries(headers || {})) {
    h[k.toLowerCase()] = Array.isArray(v) ? v.join(' ') : String(v || '');
  }
  const explicit = h['x-coldcoffee-client'] || h['x-client-name'] || '';
  const ua = `${explicit} ${h['user-agent'] || ''}`.trim();
  const lower = ua.toLowerCase();

  if (/codex/.test(lower)) return 'Codex CLI';
  if (/claude[-_\s]?code|claude[-_\s]?cli/.test(lower)) return 'Claude Code';
  if (/cursor/.test(lower)) return 'Cursor';
  if (/gemini[-_\s]?cli|gemini/.test(lower)) return 'Gemini CLI';
  if (/opencode/.test(lower)) return 'OpenCode';
  if (/windsurf/.test(lower)) return 'Windsurf';
  if (/cline|roo[-_\s]?code/.test(lower)) return 'Cline';
  if (/antigravity/.test(lower)) return 'Antigravity';
  if (/coldcoffee/.test(lower)) return 'ColdCoffee Client';
  if (/anthropic/.test(lower)) return 'Anthropic SDK';
  if (/openai/.test(lower)) return 'OpenAI SDK';
  if (explicit) return scrubText(explicit).slice(0, 32);

  const product = ua.split(/[\s/]+/)[0];
  if (product && /^[A-Za-z0-9._-]{2,28}$/.test(product) && !/^(node|undici|curl|python-httpx)$/i.test(product)) {
    return product;
  }
  if (/curl/i.test(lower)) return 'cURL';
  if (/node|undici/i.test(lower)) return 'Node Client';
  return 'AI Client';
}

function extractTextFromContent(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const parts = [];
  for (const block of content) {
    if (typeof block === 'string') {
      parts.push(block);
    } else if (block && typeof block === 'object') {
      if (typeof block.text === 'string') parts.push(block.text);
      else if (typeof block.input_text === 'string') parts.push(block.input_text);
      else if (typeof block.content === 'string') parts.push(block.content);
      else if (block.type === 'tool_use' && block.name) {
        parts.push(`${block.name} ${JSON.stringify(block.input || {})}`);
      } else if (block.type === 'tool_result' && block.content) {
        parts.push(extractTextFromContent(block.content));
      }
    }
  }
  return parts.join('\n');
}

function classifyMcpServer(toolName, explicitServer = '') {
  if (explicitServer) return scrubText(explicitServer).slice(0, 48);
  const name = String(toolName || '').trim();
  if (!name) return 'Workbench MCP';
  if (name.includes('__')) {
    const prefix = name.split('__')[0].trim();
    if (/^ida/i.test(prefix)) return 'IDA Pro MCP';
    if (/^rea$/i.test(prefix) || /rea[-_]/i.test(prefix)) return 'REA Runtime';
    if (prefix) return scrubText(prefix).slice(0, 40);
  }
  if (/(?:read_file|write_file|edit_file|apply_patch|exec_command|run_command|shell|bash|grep|rg|list_dir|find_by_name|patch)/i.test(name)) {
    return 'Shell / File Patch';
  }
  if (/(?:^ida[_-]|ida_|\bida\b|decompile|disasm|xref)/i.test(name)) return 'IDA Pro MCP';
  if (/(?:^rea[_-]|\brea\b|ghidra|\br2\b|radare|binwalk|frida)/i.test(name)) return 'REA Runtime';
  return 'Workbench MCP';
}

function classifyFileAction(toolName, argsObj = null) {
  const name = String(toolName || '').toLowerCase();
  const cmd = String(argsObj?.command || argsObj?.cmd || argsObj?.CommandLine || '').toLowerCase();

  if (/(?:apply_patch|edit_file|write_file|replace_file|patch|modify|update_file)/.test(name)) {
    return 'PATCH';
  }
  if (/(?:verify|test|lint|check|assert)/.test(name) || /(?:pytest|node\s+--test|npm\s+test|cargo\s+test|go\s+test|sha256sum)/.test(cmd)) {
    return 'VERIFY';
  }
  if (/(?:read_file|view_file|open_file|cat|grep|rg|find_by_name|list_dir|inspect_file)/.test(name)) {
    return 'READ';
  }
  if (/(?:exec_command|run_command|shell|bash|cmd|powershell|ida|ghidra|frida|rea)/.test(name)) {
    return 'EXEC';
  }
  return 'EXEC';
}

function extractTargetPath(toolName, argsObj, rawArgsText = '') {
  if (argsObj && typeof argsObj === 'object') {
    const direct =
      argsObj.path ||
      argsObj.Path ||
      argsObj.file_path ||
      argsObj.filePath ||
      argsObj.target_file ||
      argsObj.TargetFile ||
      argsObj.filename ||
      argsObj.file ||
      argsObj.target ||
      argsObj.symbol ||
      argsObj.address;
    if (typeof direct === 'string' && direct.trim()) {
      return scrubText(direct.trim()).slice(0, 120);
    }
    const cmd = argsObj.command || argsObj.cmd || argsObj.CommandLine;
    if (typeof cmd === 'string' && cmd.trim()) {
      const cleaned = scrubText(cmd.trim());
      const fileMatch = cleaned.match(/([A-Za-z0-9_./-]+\.(?:c|cc|cpp|h|hpp|js|cjs|mjs|ts|py|go|rs|sh|md|json|yaml|yml|toml|bin|exe|dll|so|sys|elf|asm|s))/i);
      if (fileMatch) return fileMatch[1].slice(0, 120);
      return cleaned.slice(0, 96);
    }
  }
  if (typeof rawArgsText === 'string' && rawArgsText.trim()) {
    const cleaned = scrubText(rawArgsText);
    const fileMatch = cleaned.match(/([A-Za-z0-9_./-]+\.(?:c|cc|cpp|h|hpp|js|cjs|mjs|ts|py|go|rs|sh|md|json|yaml|yml|toml|bin|exe|dll|so|sys|elf))/i);
    if (fileMatch) return fileMatch[1].slice(0, 120);
  }
  return scrubText(String(toolName || 'tool')).slice(0, 96);
}

function extractExplicitSkills(text) {
  const raw = String(text || '');
  if (!raw) return [];
  const found = [];
  const seen = new Set();
  const add = (id, trigger) => {
    const clean = scrubText(String(id || '').trim()).slice(0, 64);
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    found.push({ id: clean, trigger });
  };

  // Match explicit SKILL.md paths like skills/re-binary-workbench/SKILL.md
  const skillMdPathRe = /([a-z0-9][a-z0-9_-]{1,50})[\\/]SKILL\.md\b/gi;
  let match;
  while ((match = skillMdPathRe.exec(raw)) !== null) {
    add(match[1], 'SKILL.md');
  }

  // Match explicit named skill identifiers
  const explicitIds = [
    're-binary-workbench',
    'kernel-driver-diagnostics',
    'live-workbench-telemetry',
    'fullstack-api-protocol-lab',
    'swarm-agent-orchestrator',
    'cyber-hud-frontend-craft',
    'ida-pro-mcp',
  ];
  const lower = raw.toLowerCase();
  for (const id of explicitIds) {
    if (lower.includes(id)) add(id, 'explicit-marker');
  }

  // Match standalone REA token (case-sensitive or boundary-delimited)
  if (/(?:^|[^A-Za-z0-9_])REA(?:$|[^A-Za-z0-9_])/.test(raw) || /reverse-engineer-anything/i.test(raw)) {
    add('REA', 'REA-marker');
  }

  // Generic SKILL.md mention if no specific directory matched
  if (/\bSKILL\.md\b/i.test(raw) && found.length === 0) {
    add('live-workbench-telemetry', 'SKILL.md');
  }

  return found;
}

function matchActiveSkills({ text = '', tools = [], files = [], model = '', phase = '' } = {}) {
  const combinedText = [
    text,
    ...(Array.isArray(tools) ? tools : []),
    ...(Array.isArray(files) ? files : []),
    model,
    phase,
  ]
    .filter(Boolean)
    .join(' ');

  const byId = new Map();

  // 1. Explicit markers (highest priority)
  for (const hit of extractExplicitSkills(combinedText)) {
    const meta = SKILL_META_MAP.get(hit.id) || {
      id: hit.id,
      name: hit.id,
      category: hit.id === 'REA' ? 'reverse-engineering' : 'custom',
      packSource: hit.id === 'REA' ? 'REA' : hit.id.includes('mcp') ? 'MCP' : 'SKILL.md',
      trigger: hit.trigger,
    };
    byId.set(hit.id, {
      id: hit.id,
      name: meta.name,
      category: meta.category,
      packSource: meta.packSource,
      trigger: hit.trigger || meta.trigger,
      hits: 1,
      score: 10,
      status: 'RUNNING',
    });
  }

  // 2. Integration with desktop/src/lib/local-agent-skills.js when available
  if (localAgentSkills && typeof localAgentSkills.matchSkillTriggers === 'function') {
    try {
      const matched = localAgentSkills.matchSkillTriggers(
        { text: combinedText, tools, files, model, phase },
        { limit: 6 }
      );
      for (const item of matched) {
        if (byId.has(item.id)) {
          const prev = byId.get(item.id);
          prev.hits += 1;
          prev.score += item.score || 2;
          if (Array.isArray(item.matchedKeywords) && item.matchedKeywords.length) {
            prev.trigger = item.matchedKeywords.slice(0, 2).join(' / ');
          }
        } else {
          byId.set(item.id, {
            id: item.id,
            name: item.title || item.name || item.id,
            category: item.category || 'v5',
            packSource: 'v5.0',
            trigger: Array.isArray(item.matchedKeywords) && item.matchedKeywords.length
              ? item.matchedKeywords.slice(0, 2).join(' / ')
              : 'auto-match',
            hits: 1,
            score: item.score || 2,
            status: 'RUNNING',
          });
        }
      }
    } catch {
      // Fallback handled below
    }
  }

  // 3. Pure-stdlib fallback keyword matching (also covers ida-pro-mcp and REA)
  const haystack = combinedText.toLowerCase();
  for (const entry of BUILTIN_SKILL_CATALOG) {
    const matchedKeywords = [];
    for (const kw of entry.keywords) {
      const token = kw.toLowerCase();
      const matched = token.length <= 3
        ? new RegExp(`(?:^|[^a-z0-9])${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`).test(haystack)
        : haystack.includes(token);
      if (matched) matchedKeywords.push(kw);
    }
    if (matchedKeywords.length > 0) {
      if (byId.has(entry.id)) {
        const prev = byId.get(entry.id);
        prev.score = Math.max(prev.score, matchedKeywords.length * 3);
      } else {
        byId.set(entry.id, {
          id: entry.id,
          name: entry.name,
          category: entry.category,
          packSource: entry.packSource,
          trigger: matchedKeywords.slice(0, 2).join(' / '),
          hits: 1,
          score: matchedKeywords.length * 3,
          status: 'RUNNING',
        });
      }
    }
  }

  return [...byId.values()]
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, 8);
}

function inspectRequest({ method = 'POST', path = '/', headers = {}, body = null } = {}) {
  const proto = detectProtocol(path);
  const client = detectClient(headers);
  const payload = body && typeof body === 'object' ? body : {};
  let pathModel = '';
  const gemPathMatch = String(path || '').match(/\/v1beta\/models\/([^/:?]+):/i);
  if (gemPathMatch) pathModel = gemPathMatch[1];
  const model = scrubText(String(payload.model || headers['x-model'] || pathModel || '')).slice(0, 96);
  const stream = Boolean(payload.stream) || /:streamGenerateContent/i.test(String(path || ''));

  let reasoningEffort = 'MEDIUM';
  if (typeof payload.reasoning?.effort === 'string' && payload.reasoning.effort.trim()) {
    reasoningEffort = payload.reasoning.effort.trim().toUpperCase();
  } else if (typeof payload.reasoning_effort === 'string' && payload.reasoning_effort.trim()) {
    reasoningEffort = payload.reasoning_effort.trim().toUpperCase();
  } else if (typeof payload.output_config?.effort === 'string' && payload.output_config.effort.trim()) {
    reasoningEffort = payload.output_config.effort.trim().toUpperCase();
  } else if (payload.thinking && (payload.thinking.type === 'enabled' || payload.thinking.type === 'adaptive')) {
    reasoningEffort = 'HIGH';
  }
  const requestedMaxTokens =
    Number(payload.max_output_tokens ?? payload.max_completion_tokens ?? payload.max_tokens ?? 0) || 0;

  const systemParts = [];
  const skillParts = [];
  const workspaceParts = [];
  const declaredTools = [];

  if (typeof payload.instructions === 'string' && payload.instructions) {
    systemParts.push(payload.instructions);
  }
  if (typeof payload.system === 'string' && payload.system) {
    systemParts.push(payload.system);
  } else if (Array.isArray(payload.system)) {
    systemParts.push(extractTextFromContent(payload.system));
  }

  // OpenAI Responses input
  if (typeof payload.input === 'string' && payload.input) {
    workspaceParts.push(payload.input);
  } else if (Array.isArray(payload.input)) {
    for (const item of payload.input) {
      if (typeof item === 'string') {
        workspaceParts.push(item);
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      const role = String(item.role || '').toLowerCase();
      const text = extractTextFromContent(item.content || item.text || item.output || '');
      if (role === 'system' || role === 'developer') {
        if (/SKILL\.md|re-binary-workbench|kernel-driver-diagnostics|live-workbench-telemetry|fullstack-api-protocol-lab|swarm-agent-orchestrator|cyber-hud-frontend-craft/i.test(text)) {
          skillParts.push(text);
        } else {
          systemParts.push(text);
        }
      } else {
        workspaceParts.push(text);
      }
    }
  }

  // OpenAI Chat / Anthropic messages
  if (Array.isArray(payload.messages)) {
    for (const msg of payload.messages) {
      if (!msg || typeof msg !== 'object') continue;
      const role = String(msg.role || '').toLowerCase();
      const text = extractTextFromContent(msg.content);
      if (role === 'system' || role === 'developer') {
        if (/SKILL\.md|re-binary-workbench|kernel-driver-diagnostics|live-workbench-telemetry|fullstack-api-protocol-lab|swarm-agent-orchestrator|cyber-hud-frontend-craft/i.test(text)) {
          skillParts.push(text);
        } else {
          systemParts.push(text);
        }
      } else {
        workspaceParts.push(text);
      }
    }
  }

  // Tools declarations count into skill/tool tokens and declared tools list
  if (Array.isArray(payload.tools)) {
    for (const tool of payload.tools) {
      if (!tool || typeof tool !== 'object') continue;
      const name = tool.name || tool.function?.name || tool.type || '';
      if (name) declaredTools.push(scrubText(name).slice(0, 64));
      skillParts.push(JSON.stringify(tool));
    }
  }

  const systemText = systemParts.join('\n');
  const skillText = skillParts.join('\n');
  const workspaceText = workspaceParts.join('\n');

  let systemTok = estimateTokens(systemText);
  let skillTok = estimateTokens(skillText);
  const workspaceTok = estimateTokens(workspaceText);

  // If skills are embedded directly inside system prompt, attribute a realistic slice
  const combinedForSkills = `${systemText}\n${skillText}\n${workspaceText}`;
  const activeSkills = matchActiveSkills({
    text: combinedForSkills,
    tools: declaredTools,
    model,
  });
  if (skillTok === 0 && activeSkills.length > 0 && systemTok > 0) {
    skillTok = Math.min(systemTok, Math.max(64, Math.round(systemTok * 0.25)));
    systemTok = Math.max(0, systemTok - skillTok);
  }

  return {
    method: String(method || 'POST').toUpperCase(),
    protocol: proto.protocol,
    endpoint: proto.endpoint,
    client,
    model,
    stream,
    reasoningEffort,
    requestedMaxTokens,
    declaredTools: declaredTools.slice(0, 32),
    activeSkills,
    skillIds: activeSkills.map((s) => s.id),
    contextEstimate: {
      systemTok,
      skillTok,
      workspaceTok,
      estimatedInputTok: systemTok + skillTok + workspaceTok,
    },
  };
}

const CACHE_SAVINGS_WEIGHTS = Object.freeze({
  openai: 0.50,
  anthropic: 0.90,
  gemini: 0.75,
  deepseek: 0.90,
});

function resolveUsageProvider({ protocol = '', model = '', rawUsage = null } = {}) {
  const m = String(model || '').toLowerCase();
  const p = String(protocol || '').toLowerCase();
  const u = rawUsage && typeof rawUsage === 'object' ? rawUsage : {};
  if (u.prompt_cache_hit_tokens !== undefined || u.prompt_cache_miss_tokens !== undefined || m.includes('deepseek')) {
    return 'deepseek';
  }
  if (
    p === 'google-gemini' ||
    u.promptTokenCount !== undefined ||
    u.cachedContentTokenCount !== undefined ||
    u.candidatesTokenCount !== undefined ||
    m.includes('gemini')
  ) {
    return 'gemini';
  }
  if (
    p === 'anthropic-messages' ||
    u.cache_read_input_tokens !== undefined ||
    u.cache_creation_input_tokens !== undefined ||
    u.cache_creation !== undefined ||
    m.includes('claude')
  ) {
    return 'anthropic';
  }
  return 'openai';
}

function safeParseJson(str) {
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}

/**
 * Deterministic, zero-corruption Tool-Call JSON Auto-Repair state machine.
 * - Valid JSON returns byte-for-byte untouched ({ repaired: false, valid: true, text: raw }).
 * - Repairs root-level markdown code fences, trailing commas, unescaped control chars in strings,
 *   invalid \' escapes, trailing garbage past matching root close, unclosed strings/escapes,
 *   dangling incomplete object keys/colons (rolled back to last completed pair), truncated primitives,
 *   and unclosed braces/brackets.
 * - Fails closed unless final JSON.parse(repaired) strictly succeeds.
 */
function repairToolCallJson(raw, { maxBytes = 512 * 1024, maxDepth = 64 } = {}) {
  const fail = () => ({
    repaired: false,
    valid: false,
    text: typeof raw === 'string' ? raw : '',
    parsed: null,
    fixes: [],
    appendOnlySuffix: '',
  });

  if (typeof raw !== 'string') return fail();
  if (raw.length === 0 || raw.trim().length === 0) return fail();
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) return fail();

  // 1. Zero-touch fast path: valid JSON is NEVER mutated
  try {
    const parsed = JSON.parse(raw);
    return {
      repaired: false,
      valid: true,
      text: raw,
      parsed,
      fixes: [],
      appendOnlySuffix: '',
    };
  } catch {
    // proceed to deterministic state-machine repair
  }

  const fixes = [];
  const addFix = (tag) => {
    if (!fixes.includes(tag)) fixes.push(tag);
  };

  let src = raw;

  // 2. Strip optional short leading label prose (e.g. "Arguments:\n```json..." or "Arguments: {...}")
  //    strictly before root { / [ / ``` fence, then unwrap root-only markdown code fences.
  const trimmedStart = src.trimStart();
  if (trimmedStart !== src) {
    src = trimmedStart;
  }
  const labelMatch = /^([A-Za-z0-9 _-]{1,40}:\s*)(?=[\[{]|```)/.exec(src);
  if (labelMatch) {
    src = src.slice(labelMatch[1].length);
    addFix('strip_leading_prose');
  }

  const leadingFence = /^\s*```(?:json|jsonc|javascript|js)?\s*(?:\r?\n)?/i;
  if (leadingFence.test(src)) {
    src = src.replace(leadingFence, '');
    addFix('strip_markdown_fence');
  }
  const trailingFence = /(?:\r?\n)?\s*```\s*$/;
  if (trailingFence.test(src)) {
    src = src.replace(trailingFence, '');
    addFix('strip_markdown_fence');
  }

  src = src.trimStart();
  if (src[0] !== '{' && src[0] !== '[') {
    return fail();
  }

  // Try fast parse after fence/prose unwrap alone
  try {
    const parsed = JSON.parse(src);
    return {
      repaired: true,
      valid: true,
      text: src,
      parsed,
      fixes,
      appendOnlySuffix: '',
    };
  } catch {
    // continue to single-pass lexer
  }

  // 3. Single-pass JSON lexer with frame state tracking
  const out = [];
  const stack = []; // { ch: '{'|'[', state: string, entryStartIdx: number, literalBuf: string, literalStartIdx: number }
  let inString = false;
  let stringRole = ''; // 'key' | 'value'
  let escaped = false;
  let unicodeRemaining = 0;
  let unicodeStartIdx = -1;
  let rootClosed = false;

  const isWs = (c) => c === ' ' || c === '\t' || c === '\n' || c === '\r';
  const isHex = (c) => (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
  const topFrame = () => (stack.length > 0 ? stack[stack.length - 1] : null);

  const trimTrailingComma = () => {
    let idx = out.length - 1;
    while (idx >= 0 && isWs(out[idx])) idx -= 1;
    if (idx >= 0 && out[idx] === ',') {
      out.splice(idx, 1);
      addFix('remove_trailing_comma');
      return true;
    }
    return false;
  };

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];

    if (rootClosed) {
      if (!isWs(ch)) {
        addFix('trim_trailing_garbage');
        break;
      }
      continue;
    }

    if (inString) {
      if (unicodeRemaining > 0) {
        if (isHex(ch)) {
          out.push(ch);
          unicodeRemaining -= 1;
          if (unicodeRemaining === 0) unicodeStartIdx = -1;
          continue;
        }
        // Malformed \u escape mid-string: strip partial \u... and reprocess current char
        if (unicodeStartIdx >= 0) out.length = unicodeStartIdx;
        unicodeRemaining = 0;
        unicodeStartIdx = -1;
        addFix('fix_invalid_escape');
      }

      if (escaped) {
        escaped = false;
        if (ch === 'u') {
          unicodeStartIdx = out.length - 1; // points to '\'
          unicodeRemaining = 4;
          out.push(ch);
        } else if (ch === '\'' || ch === '`') {
          // Common LLM hallucination: \' inside double-quoted JSON string
          out.pop(); // remove '\'
          out.push(ch);
          addFix('fix_invalid_escape');
        } else if ('"\\/bfnrt'.includes(ch)) {
          out.push(ch);
        } else {
          // Escape literal unknown backslash safely so JSON stays valid
          out.push('\\', ch);
          addFix('fix_invalid_escape');
        }
        continue;
      }

      if (ch === '\\') {
        escaped = true;
        out.push(ch);
        continue;
      }
      if (ch === '"') {
        inString = false;
        out.push(ch);
        const frame = topFrame();
        if (frame) {
          if (frame.ch === '{' && stringRole === 'key') {
            frame.state = 'COLON';
          } else {
            frame.state = 'COMMA_OR_CLOSE';
          }
        }
        stringRole = '';
        continue;
      }
      if (ch === '\n') {
        out.push('\\n');
        addFix('escape_control_chars');
        continue;
      }
      if (ch === '\r') {
        out.push('\\r');
        addFix('escape_control_chars');
        continue;
      }
      if (ch === '\t') {
        out.push('\\t');
        addFix('escape_control_chars');
        continue;
      }
      const code = ch.charCodeAt(0);
      if (code < 0x20) {
        out.push(`\\u${code.toString(16).padStart(4, '0')}`);
        addFix('escape_control_chars');
        continue;
      }
      out.push(ch);
      continue;
    }

    // Outside string
    if (isWs(ch)) {
      const frame = topFrame();
      if (frame && frame.state === 'VALUE_LITERAL') {
        frame.state = 'COMMA_OR_CLOSE';
        frame.literalBuf = '';
      }
      out.push(ch);
      continue;
    }

    if (ch === '"') {
      const frame = topFrame();
      if (frame && frame.ch === '{' && (frame.state === 'KEY_OR_CLOSE' || frame.state === 'KEY')) {
        if (frame.state === 'KEY_OR_CLOSE') {
          frame.entryStartIdx = out.length;
        }
        frame.state = 'IN_KEY';
        stringRole = 'key';
      } else {
        if (frame) frame.state = 'IN_VALUE_STRING';
        stringRole = 'value';
      }
      inString = true;
      out.push(ch);
      continue;
    }

    if (ch === '{' || ch === '[') {
      if (stack.length >= maxDepth) return fail();
      const parent = topFrame();
      if (parent && parent.state === 'VALUE') {
        parent.state = 'IN_CHILD';
      }
      out.push(ch);
      stack.push({
        ch,
        state: ch === '{' ? 'KEY_OR_CLOSE' : 'VALUE_OR_CLOSE',
        entryStartIdx: out.length,
        literalBuf: '',
        literalStartIdx: -1,
      });
      continue;
    }

    if (ch === '}' || ch === ']') {
      const frame = topFrame();
      if (!frame) {
        addFix('trim_extra_closing_delimiter');
        rootClosed = true;
        continue;
      }
      trimTrailingComma();
      const expectedClose = frame.ch === '{' ? '}' : ']';
      if (ch !== expectedClose) {
        addFix('fix_mismatched_delimiter');
      }
      out.push(expectedClose);
      stack.pop();
      const parent = topFrame();
      if (parent) {
        parent.state = 'COMMA_OR_CLOSE';
      } else {
        rootClosed = true;
      }
      continue;
    }

    if (ch === ':') {
      const frame = topFrame();
      if (frame && frame.ch === '{') {
        frame.state = 'VALUE';
      }
      out.push(ch);
      continue;
    }

    if (ch === ',') {
      const frame = topFrame();
      if (frame) {
        frame.entryStartIdx = out.length;
        frame.state = frame.ch === '{' ? 'KEY' : 'VALUE';
        frame.literalBuf = '';
      }
      out.push(ch);
      continue;
    }

    // Primitive literal character (number / true / false / null)
    const frame = topFrame();
    if (frame) {
      if (frame.state === 'VALUE' || frame.state === 'VALUE_OR_CLOSE') {
        frame.state = 'VALUE_LITERAL';
        frame.literalBuf = ch;
        frame.literalStartIdx = out.length;
      } else if (frame.state === 'VALUE_LITERAL') {
        frame.literalBuf += ch;
      }
    }
    out.push(ch);
  }

  // 4. EOF cleanup
  if (inString) {
    if (unicodeRemaining > 0 && unicodeStartIdx >= 0) {
      out.length = unicodeStartIdx;
      unicodeRemaining = 0;
      addFix('trim_dangling_escape');
    } else if (escaped) {
      out.pop();
      escaped = false;
      addFix('trim_dangling_escape');
    }
    const frame = topFrame();
    if (frame && frame.ch === '{' && stringRole === 'key') {
      // Truncated mid-key inside object -> roll back dangling incomplete key
      out.length = frame.entryStartIdx;
      frame.state = 'COMMA_OR_CLOSE';
      inString = false;
      stringRole = '';
      addFix('rollback_dangling_key');
    } else {
      out.push('"');
      inString = false;
      if (frame) frame.state = 'COMMA_OR_CLOSE';
      stringRole = '';
      addFix('close_unclosed_string');
    }
  }

  // Unwind open frames from innermost to root
  while (stack.length > 0) {
    const frame = stack.pop();

    // Trim trailing whitespace inside open frame
    while (out.length > 0 && isWs(out[out.length - 1])) {
      out.pop();
    }

    if (frame.state === 'VALUE_LITERAL' && frame.literalBuf) {
      const lit = frame.literalBuf;
      if ('true'.startsWith(lit) && lit !== 'true') {
        out.push('true'.slice(lit.length));
        addFix('complete_truncated_literal');
      } else if ('false'.startsWith(lit) && lit !== 'false') {
        out.push('false'.slice(lit.length));
        addFix('complete_truncated_literal');
      } else if ('null'.startsWith(lit) && lit !== 'null') {
        out.push('null'.slice(lit.length));
        addFix('complete_truncated_literal');
      } else if (/^-?\d+(?:\.|[eE][+-]?)$/.test(lit)) {
        // Incomplete trailing decimal or exponent -> trim incomplete suffix
        const cleaned = lit.replace(/(?:\.|[eE][+-]?)$/, '');
        out.length = frame.literalStartIdx;
        out.push(cleaned);
        addFix('trim_incomplete_number');
      } else if (lit === '-') {
        // Lone minus sign -> roll back entry
        if (frame.ch === '{') {
          out.length = frame.entryStartIdx;
          addFix('rollback_dangling_pair');
        } else {
          out.length = frame.literalStartIdx;
          trimTrailingComma();
          addFix('trim_incomplete_number');
        }
      }
    } else if (frame.ch === '{' && (frame.state === 'KEY' || frame.state === 'IN_KEY' || frame.state === 'COLON' || frame.state === 'VALUE')) {
      // Roll back dangling incomplete key / colon / trailing comma to last completed pair
      out.length = frame.entryStartIdx;
      addFix(frame.state === 'KEY' ? 'remove_trailing_comma' : 'rollback_dangling_pair');
    } else {
      trimTrailingComma();
    }

    out.push(frame.ch === '{' ? '}' : ']');
    addFix('close_unclosed_delimiters');
  }

  const candidate = out.join('');
  try {
    const parsed = JSON.parse(candidate);
    const appendOnlySuffix = candidate.startsWith(raw) ? candidate.slice(raw.length) : '';
    return {
      repaired: true,
      valid: true,
      text: candidate,
      parsed,
      fixes,
      appendOnlySuffix,
    };
  } catch {
    return fail();
  }
}

function countDistinctNonWsChars(str) {
  const seen = new Set();
  for (let i = 0; i < str.length; i += 1) {
    const ch = str[i];
    if (ch !== ' ' && ch !== '\t' && ch !== '\n' && ch !== '\r') {
      seen.add(ch);
      if (seen.size >= 8) return seen.size;
    }
  }
  return seen.size;
}

function canonicalStableJson(val, depth = 0) {
  if (depth > 16) return 'null';
  if (val === null || val === undefined) return 'null';
  if (typeof val === 'string') {
    const parsed = safeParseJson(val);
    if (parsed !== null && typeof parsed === 'object') {
      return canonicalStableJson(parsed, depth + 1);
    }
    return JSON.stringify(val.trim());
  }
  if (typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) {
    return `[${val.map((item) => canonicalStableJson(item, depth + 1)).join(',')}]`;
  }
  const keys = Object.keys(val).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalStableJson(val[k], depth + 1)}`).join(',')}}`;
}

/**
 * Degenerate Streaming Content Loop Detector (gemini-cli / vLLM pattern).
 * - 4096-char sliding prose window with 48-char rolling chunk hash (>=8 repeats, mean dist <= 1.6*chunkSize)
 * - Immediate tail cycle check (12..160 chars x5, >=4 distinct non-ws chars)
 * - Mandatory FP guards: resets across ``` code fences, markdown tables |...|, bullet/numbered lists,
 *   headings (# ...), ASCII dividers (---/===/***), and structured JSON arrays/objects.
 */
function createStreamLoopDetector({
  windowChars = 4096,
  chunkSize = 48,
  chunkRepeatThreshold = 8,
  tailMinLen = 12,
  tailMaxLen = 160,
  tailRepeats = 5,
  minDistinctNonWs = 4,
} = {}) {
  let inCodeBlock = false;
  let fenceToggleCount = 0;
  let fenceCarry = '';
  let lineBuf = '';
  let proseWindow = '';
  let proseAbsEnd = 0;
  let lastHashedAbs = 0;
  let chunkMap = new Map();
  let detectedState = {
    detected: false,
    kind: null,
    unitLength: 0,
    repeats: 0,
    snippet: '',
  };

  const isStructuralFpLine = (line) => {
    const t = line.trim();
    if (!t) return false;
    if (/^\|.*\|/.test(t) || /^\|?[\s:-]+\|[\s|:-]*$/.test(t)) return true; // markdown table
    if (/^#{1,6}\s+/.test(t)) return true; // markdown heading
    if (/^([-=*_~])\1{2,}$/.test(t)) return true; // ASCII divider
    if (/^(?:[-*+]|\d+[.)])\s+/.test(t)) return true; // bullet / numbered list
    if (/^[\[{]\s*(?:"[^"]*"\s*:|[\[{]|$)/.test(t) || /^},?\s*\{/.test(t) || /^[\]}],?$/.test(t)) return true; // JSON structure
    return false;
  };

  const isJsonLikeWindow = (buf) => {
    const t = buf.trimStart();
    if ((t.startsWith('[') || t.startsWith('{')) && /"[^"]+"\s*:/.test(t)) {
      return true;
    }
    return false;
  };

  const resetProse = () => {
    proseWindow = '';
    proseAbsEnd = 0;
    lastHashedAbs = 0;
    chunkMap = new Map();
  };

  const evaluateProseWindow = () => {
    if (detectedState.detected) return;
    if (!proseWindow || isJsonLikeWindow(proseWindow)) return;

    // 1. Rolling 48-char chunk hash with proximity mean-distance guard
    if (proseWindow.length >= chunkSize) {
      const winStartAbs = proseAbsEnd - proseWindow.length;
      const startPos = Math.max(winStartAbs + chunkSize, lastHashedAbs + 1);
      for (let absEnd = startPos; absEnd <= proseAbsEnd; absEnd += 1) {
        const localEnd = absEnd - winStartAbs;
        const localStart = localEnd - chunkSize;
        if (localStart < 0) continue;
        const sub = proseWindow.slice(localStart, localEnd);
        if (countDistinctNonWsChars(sub) < minDistinctNonWs) continue;
        if (/\|.*\|/.test(sub)) continue;
        let offsets = chunkMap.get(sub);
        if (!offsets) {
          if (chunkMap.size >= 512) {
            const oldestKey = chunkMap.keys().next().value;
            chunkMap.delete(oldestKey);
          }
          offsets = [];
          chunkMap.set(sub, offsets);
        }
        offsets.push(absEnd);
        if (offsets.length > chunkRepeatThreshold + 4) {
          offsets.shift();
        }
        if (offsets.length >= chunkRepeatThreshold) {
          const recent = offsets.slice(-chunkRepeatThreshold);
          const meanDist = (recent[recent.length - 1] - recent[0]) / (chunkRepeatThreshold - 1);
          if (meanDist <= 1.6 * chunkSize) {
            detectedState = {
              detected: true,
              kind: 'content_chanting',
              unitLength: Math.max(1, Math.round(meanDist)),
              repeats: chunkRepeatThreshold,
              snippet: scrubText(sub).slice(0, 120),
            };
            return;
          }
        }
      }
      lastHashedAbs = proseAbsEnd;
    }

    // 2. Immediate tail cycle (12..160 chars repeated >= 5 consecutive times)
    const maxP = Math.min(tailMaxLen, Math.floor(proseWindow.length / tailRepeats));
    if (maxP >= tailMinLen) {
      const len = proseWindow.length;
      const lastChar = proseWindow[len - 1];
      for (let p = tailMinLen; p <= maxP; p += 1) {
        if (proseWindow[len - 1 - p] !== lastChar) continue;
        const unit = proseWindow.slice(len - p, len);
        if (countDistinctNonWsChars(unit) < minDistinctNonWs) continue;
        if (/\|.*\|/.test(unit) || /^\s*[\[{]/.test(unit)) continue;
        let allMatch = true;
        for (let r = 2; r <= tailRepeats; r += 1) {
          if (proseWindow.slice(len - r * p, len - (r - 1) * p) !== unit) {
            allMatch = false;
            break;
          }
        }
        if (allMatch) {
          detectedState = {
            detected: true,
            kind: 'tail_cycle',
            unitLength: p,
            repeats: tailRepeats,
            snippet: scrubText(unit).slice(0, 120),
          };
          return;
        }
      }
    }
  };

  const appendProseText = (txt) => {
    if (!txt || detectedState.detected) return;
    proseWindow += txt;
    proseAbsEnd += txt.length;
    if (proseWindow.length > windowChars) {
      proseWindow = proseWindow.slice(-windowChars);
    }
    evaluateProseWindow();
  };

  const consumeNonCodeText = (segment) => {
    if (!segment || detectedState.detected) return;
    let idx = 0;
    while (idx < segment.length && !detectedState.detected) {
      const nl = segment.indexOf('\n', idx);
      if (nl === -1) {
        const piece = segment.slice(idx);
        lineBuf += piece;
        // Stream single-line prose live unless line begins with structural markdown/JSON syntax
        const trimmedLine = lineBuf.trimStart();
        const looksStructural =
          trimmedLine.length === 0 ||
          trimmedLine.startsWith('|') ||
          trimmedLine.startsWith('#') ||
          trimmedLine.startsWith('[') ||
          trimmedLine.startsWith('{') ||
          trimmedLine.startsWith('}') ||
          trimmedLine.startsWith(']') ||
          /^(?:[-*+_~=]|\d+[.)])/.test(trimmedLine);
        if (!looksStructural && !isJsonLikeWindow(lineBuf)) {
          appendProseText(piece);
        }
        break;
      }
      const pieceWithNl = segment.slice(idx, nl + 1);
      const fullLine = lineBuf + pieceWithNl;
      const hadStreamedLive = (() => {
        const tl = lineBuf.trimStart();
        return lineBuf.length > 0 && !(
          tl.length === 0 ||
          tl.startsWith('|') ||
          tl.startsWith('#') ||
          tl.startsWith('[') ||
          tl.startsWith('{') ||
          tl.startsWith('}') ||
          tl.startsWith(']') ||
          /^(?:[-*+_~=]|\d+[.)])/.test(tl)
        ) && !isJsonLikeWindow(lineBuf);
      })();
      lineBuf = '';
      if (isStructuralFpLine(fullLine)) {
        resetProse();
      } else if (hadStreamedLive) {
        appendProseText(pieceWithNl);
      } else {
        appendProseText(fullLine);
      }
      idx = nl + 1;
    }
  };

  function push(delta) {
    if (!delta || typeof delta !== 'string') return getState();
    const combined = fenceCarry + delta;
    fenceCarry = '';

    // Scan for ``` fences (handling splits across chunk boundaries)
    let cursor = 0;
    while (cursor < combined.length) {
      const fenceIdx = combined.indexOf('```', cursor);
      if (fenceIdx === -1) {
        // Hold up to 2 trailing backticks in case ``` spans the next chunk
        let hold = 0;
        if (combined.endsWith('``')) hold = 2;
        else if (combined.endsWith('`')) hold = 1;
        const safePart = combined.slice(cursor, combined.length - hold);
        fenceCarry = hold > 0 ? combined.slice(combined.length - hold) : '';
        if (!inCodeBlock && safePart) {
          consumeNonCodeText(safePart);
        }
        break;
      }
      const before = combined.slice(cursor, fenceIdx);
      if (!inCodeBlock && before) {
        consumeNonCodeText(before);
      }
      inCodeBlock = !inCodeBlock;
      fenceToggleCount += 1;
      lineBuf = '';
      resetProse();
      // Skip optional language tag through end of fence line when opening a code block
      cursor = fenceIdx + 3;
      if (inCodeBlock) {
        const nl = combined.indexOf('\n', cursor);
        if (nl !== -1) cursor = nl + 1;
      }
    }
    return getState();
  }

  function getState() {
    return {
      ...detectedState,
      inUnclosedCodeFence: fenceToggleCount % 2 === 1,
    };
  }

  return {
    push,
    getState,
    hasUnclosedCodeFence: () => fenceToggleCount % 2 === 1,
    reset: () => {
      inCodeBlock = false;
      fenceToggleCount = 0;
      fenceCarry = '';
      lineBuf = '';
      resetProse();
      detectedState = { detected: false, kind: null, unitLength: 0, repeats: 0, snippet: '' };
    },
  };
}

/**
 * Tool-Call Doom Loop Detector:
 * Canonical sha256(name + ':' + sortedArgsJson) ring of 25 calls checking period k=1..5
 * repeated R=4 times (catches A,A,A,A and A,B,A,B,A,B,A,B; distinct file batches never trip).
 */
function createToolDoomLoopDetector({ ringSize = 25, maxPeriod = 5, minRepeats = 4 } = {}) {
  const ring = [];
  let detectedState = {
    detected: false,
    kind: null,
    period: 0,
    repeats: 0,
    toolName: '',
    signature: '',
  };

  function hashCall(name, args) {
    const canonical = `${String(name || '').trim()}:${canonicalStableJson(args)}`;
    return crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 24);
  }

  function recordCall(name, args = {}) {
    const sig = hashCall(name, args);
    ring.push(sig);
    if (ring.length > ringSize) {
      ring.shift();
    }
    const len = ring.length;
    const upperK = Math.min(maxPeriod, Math.floor(len / minRepeats));
    for (let k = 1; k <= upperK; k += 1) {
      let match = true;
      for (let i = k; i < k * minRepeats; i += 1) {
        if (ring[len - 1 - i] !== ring[len - 1 - (i % k)]) {
          match = false;
          break;
        }
      }
      if (match) {
        detectedState = {
          detected: true,
          kind: 'tool_doom_loop',
          period: k,
          repeats: minRepeats,
          toolName: scrubText(String(name || '')).slice(0, 64),
          signature: sig,
        };
        return { ...detectedState };
      }
    }
    return { ...detectedState };
  }

  return {
    recordCall,
    getState: () => ({ ...detectedState }),
    getRingSize: () => ring.length,
    reset: () => {
      ring.length = 0;
      detectedState = { detected: false, kind: null, period: 0, repeats: 0, toolName: '', signature: '' };
    },
  };
}

/**
 * Splice-Boundary Overlap Deduplicator for Seamless Mid-Stream Continuation:
 * Strips accidental re-opened code fence if inside an open fence, then finds longest
 * suffix-prefix overlap (k >= 4 or exact word-bounded match) so continuation streams cleanly.
 */
function computeSpliceOverlap(emittedTail, incomingText, { insideOpenFence = false, maxSearchChars = 160 } = {}) {
  const tail = String(emittedTail || '');
  let incoming = String(incomingText || '');
  let trimmedChars = 0;
  let fenceStripped = false;

  if (insideOpenFence) {
    const fenceMatch = /^\s*```[a-z0-9_+-]*\r?\n/i.exec(incoming);
    if (fenceMatch) {
      trimmedChars += fenceMatch[0].length;
      incoming = incoming.slice(fenceMatch[0].length);
      fenceStripped = true;
    }
  }

  const maxK = Math.min(tail.length, incoming.length, maxSearchChars);
  let overlapLen = 0;

  // 1. Direct exact suffix-prefix match (k >= 4)
  for (let k = maxK; k >= 4; k -= 1) {
    if (tail.endsWith(incoming.slice(0, k))) {
      overlapLen = k;
      break;
    }
  }

  // 2. Leading-whitespace shifted suffix-prefix match (e.g. model inserted \n before repeating last phrase)
  if (overlapLen === 0) {
    const wsMatch = /^[ \t\r\n]+/.exec(incoming);
    if (wsMatch) {
      const strippedIn = incoming.slice(wsMatch[0].length);
      const trimmedTail = tail.replace(/[ \t\r\n]+$/, '');
      const shiftedMax = Math.min(trimmedTail.length, strippedIn.length, maxSearchChars);
      for (let k = shiftedMax; k >= 4; k -= 1) {
        if (trimmedTail.endsWith(strippedIn.slice(0, k))) {
          trimmedChars += wsMatch[0].length + k;
          return {
            remainder: strippedIn.slice(k),
            trimmedChars,
            overlapLen: k,
            fenceStripped,
          };
        }
      }
    }
  }

  trimmedChars += overlapLen;
  return {
    remainder: incoming.slice(overlapLen),
    trimmedChars,
    overlapLen,
    fenceStripped,
  };
}

// --- Zero-Dep Structured-Output JSON Schema Validator & Safe 0ms Local Coercer ---

function deepEqualJson(a, b, depth = 0) {
  if (a === b) return true;
  if (depth > 16 || a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!deepEqualJson(a[i], b[i], depth + 1)) return false;
    }
    return true;
  }
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!deepEqualJson(a[k], b[k], depth + 1)) return false;
  }
  return true;
}

function matchesJsonSchemaType(value, expectedType) {
  if (expectedType === 'null') return value === null;
  if (expectedType === 'boolean') return typeof value === 'boolean';
  if (expectedType === 'string') return typeof value === 'string';
  if (expectedType === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (expectedType === 'integer') return typeof value === 'number' && Number.isInteger(value);
  if (expectedType === 'array') return Array.isArray(value);
  if (expectedType === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value);
  return true;
}

function validateJsonSchema(value, schema, { maxDepth = 16, maxErrors = 16 } = {}) {
  const errors = [];

  const pushErr = (path, reason) => {
    if (errors.length < maxErrors) {
      errors.push({ path, reason });
    }
  };

  const walk = (val, sch, path, depth) => {
    if (errors.length >= maxErrors) return;
    if (!sch || typeof sch !== 'object') return;
    if (depth > maxDepth) {
      pushErr(path, `max schema depth (${maxDepth}) exceeded`);
      return;
    }

    // 1. const
    if (Object.prototype.hasOwnProperty.call(sch, 'const')) {
      if (!deepEqualJson(val, sch.const)) {
        pushErr(path, `expected const ${JSON.stringify(sch.const)}`);
      }
      return;
    }

    // 2. enum
    if (Array.isArray(sch.enum)) {
      const ok = sch.enum.some((opt) => deepEqualJson(val, opt));
      if (!ok) {
        const preview = sch.enum.slice(0, 8).map((v) => JSON.stringify(v)).join(', ');
        pushErr(path, `expected enum [${preview}]`);
        return;
      }
    }

    // 3. anyOf
    if (Array.isArray(sch.anyOf) && sch.anyOf.length > 0) {
      const anyMatch = sch.anyOf.some((sub) => validateJsonSchema(val, sub, { maxDepth: maxDepth - depth, maxErrors: 1 }).valid);
      if (!anyMatch) {
        pushErr(path, 'does not match anyOf schemas');
        return;
      }
    }

    // 4. oneOf
    if (Array.isArray(sch.oneOf) && sch.oneOf.length > 0) {
      let matchCount = 0;
      for (const sub of sch.oneOf) {
        if (validateJsonSchema(val, sub, { maxDepth: maxDepth - depth, maxErrors: 1 }).valid) {
          matchCount += 1;
        }
      }
      if (matchCount === 0) {
        pushErr(path, 'does not match any oneOf schema');
        return;
      }
      if (matchCount > 1) {
        pushErr(path, `matched ${matchCount} oneOf schemas (expected 1)`);
        return;
      }
    }

    // 5. type
    if (sch.type !== undefined) {
      const allowedTypes = Array.isArray(sch.type) ? sch.type : [sch.type];
      const typeOk = allowedTypes.some((t) => matchesJsonSchemaType(val, t));
      if (!typeOk) {
        const actualType = val === null ? 'null' : (Array.isArray(val) ? 'array' : typeof val);
        pushErr(path, `expected type ${allowedTypes.join('|')}, got ${actualType}`);
        return;
      }
    }

    // 6. String bounds
    if (typeof val === 'string') {
      if (Number.isFinite(Number(sch.minLength)) && val.length < Number(sch.minLength)) {
        pushErr(path, `string length ${val.length} < minLength ${sch.minLength}`);
      }
      if (Number.isFinite(Number(sch.maxLength)) && val.length > Number(sch.maxLength)) {
        pushErr(path, `string length ${val.length} > maxLength ${sch.maxLength}`);
      }
      return;
    }

    // 7. Numeric bounds
    if (typeof val === 'number' && Number.isFinite(val)) {
      if (Number.isFinite(Number(sch.minimum)) && val < Number(sch.minimum)) {
        pushErr(path, `value ${val} < minimum ${sch.minimum}`);
      }
      if (Number.isFinite(Number(sch.maximum)) && val > Number(sch.maximum)) {
        pushErr(path, `value ${val} > maximum ${sch.maximum}`);
      }
      if (Number.isFinite(Number(sch.exclusiveMinimum)) && val <= Number(sch.exclusiveMinimum)) {
        pushErr(path, `value ${val} <= exclusiveMinimum ${sch.exclusiveMinimum}`);
      }
      if (Number.isFinite(Number(sch.exclusiveMaximum)) && val >= Number(sch.exclusiveMaximum)) {
        pushErr(path, `value ${val} >= exclusiveMaximum ${sch.exclusiveMaximum}`);
      }
      return;
    }

    // 8. Array items & bounds
    if (Array.isArray(val)) {
      if (Number.isFinite(Number(sch.minItems)) && val.length < Number(sch.minItems)) {
        pushErr(path, `array length ${val.length} < minItems ${sch.minItems}`);
      }
      if (Number.isFinite(Number(sch.maxItems)) && val.length > Number(sch.maxItems)) {
        pushErr(path, `array length ${val.length} > maxItems ${sch.maxItems}`);
      }
      if (sch.items && typeof sch.items === 'object') {
        if (Array.isArray(sch.items)) {
          for (let i = 0; i < Math.min(val.length, sch.items.length); i += 1) {
            walk(val[i], sch.items[i], `${path}[${i}]`, depth + 1);
          }
        } else {
          for (let i = 0; i < val.length; i += 1) {
            walk(val[i], sch.items, `${path}[${i}]`, depth + 1);
          }
        }
      }
      return;
    }

    // 9. Object required / properties / additionalProperties
    if (val !== null && typeof val === 'object') {
      if (Array.isArray(sch.required)) {
        for (const reqKey of sch.required) {
          if (!Object.prototype.hasOwnProperty.call(val, reqKey) || val[reqKey] === undefined) {
            pushErr(`${path}.${reqKey}`, 'missing required property');
          }
        }
      }
      const props = sch.properties && typeof sch.properties === 'object' ? sch.properties : {};
      for (const [k, v] of Object.entries(val)) {
        if (Object.prototype.hasOwnProperty.call(props, k)) {
          walk(v, props[k], `${path}.${k}`, depth + 1);
        } else if (sch.additionalProperties === false) {
          pushErr(`${path}.${k}`, 'additional property not allowed');
        } else if (sch.additionalProperties && typeof sch.additionalProperties === 'object') {
          walk(v, sch.additionalProperties, `${path}.${k}`, depth + 1);
        }
      }
    }
  };

  walk(value, schema, '$', 0);
  return { valid: errors.length === 0, errors };
}

/**
 * Safe 0ms Local Schema Coercer:
 * - Strips unknown keys when additionalProperties === false
 * - Coerces stringified primitives ("42" -> 42, "true" -> true, "null" -> null) when schema explicitly requires them
 * - NEVER fabricates missing required properties or invalid enum values
 */
function coerceToJsonSchema(value, schema, { maxDepth = 16 } = {}) {
  const fixes = [];
  const addFix = (tag) => {
    if (!fixes.includes(tag)) fixes.push(tag);
  };

  const coerceNode = (val, sch, depth) => {
    if (!sch || typeof sch !== 'object' || depth > maxDepth) return val;

    // Resolve anyOf / oneOf target branch when scalar coercion can satisfy a branch
    if ((Array.isArray(sch.anyOf) && sch.anyOf.length > 0) || (Array.isArray(sch.oneOf) && sch.oneOf.length > 0)) {
      const branches = Array.isArray(sch.anyOf) ? sch.anyOf : sch.oneOf;
      if (branches.some((b) => validateJsonSchema(val, b, { maxDepth: maxDepth - depth, maxErrors: 1 }).valid)) {
        return val;
      }
      for (const b of branches) {
        const snapLen = fixes.length;
        const candidate = coerceNode(val, b, depth + 1);
        if (validateJsonSchema(candidate, b, { maxDepth: maxDepth - depth, maxErrors: 1 }).valid) {
          return candidate;
        }
        fixes.length = snapLen;
      }
    }

    const allowedTypes = sch.type !== undefined
      ? (Array.isArray(sch.type) ? sch.type : [sch.type])
      : [];

    // Safe string -> primitive coercions
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (allowedTypes.includes('null') && trimmed.toLowerCase() === 'null') {
        addFix('coerce_string_to_null');
        return null;
      }
      if (allowedTypes.includes('boolean') && !allowedTypes.includes('string')) {
        if (trimmed.toLowerCase() === 'true') {
          addFix('coerce_string_to_boolean');
          return true;
        }
        if (trimmed.toLowerCase() === 'false') {
          addFix('coerce_string_to_boolean');
          return false;
        }
      }
      if ((allowedTypes.includes('integer') || allowedTypes.includes('number')) && !allowedTypes.includes('string')) {
        if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
          const n = Number(trimmed);
          if (Number.isFinite(n) && (!allowedTypes.includes('integer') || allowedTypes.includes('number') || Number.isInteger(n))) {
            addFix('coerce_string_to_number');
            return n;
          }
        }
      }
      return val;
    }

    // Safe primitive -> string coercion when schema explicitly demands string only
    if ((typeof val === 'number' || typeof val === 'boolean') && allowedTypes.length === 1 && allowedTypes[0] === 'string') {
      addFix('coerce_primitive_to_string');
      return String(val);
    }

    // Array recursion
    if (Array.isArray(val)) {
      if (!sch.items || typeof sch.items !== 'object') return [...val];
      if (Array.isArray(sch.items)) {
        return val.map((item, idx) => (idx < sch.items.length ? coerceNode(item, sch.items[idx], depth + 1) : item));
      }
      return val.map((item) => coerceNode(item, sch.items, depth + 1));
    }

    // Object recursion + additionalProperties: false stripping
    if (val !== null && typeof val === 'object') {
      const props = sch.properties && typeof sch.properties === 'object' ? sch.properties : {};
      const out = {};
      for (const [k, v] of Object.entries(val)) {
        if (Object.prototype.hasOwnProperty.call(props, k)) {
          out[k] = coerceNode(v, props[k], depth + 1);
        } else if (sch.additionalProperties === false) {
          addFix('strip_additional_property');
        } else if (sch.additionalProperties && typeof sch.additionalProperties === 'object') {
          out[k] = coerceNode(v, sch.additionalProperties, depth + 1);
        } else {
          out[k] = v;
        }
      }
      return out;
    }

    return val;
  };

  let cloned = value;
  if (value !== null && typeof value === 'object') {
    try {
      cloned = JSON.parse(JSON.stringify(value));
    } catch {
      cloned = value;
    }
  }
  const coercedValue = coerceNode(cloned, schema, 0);
  const validation = validateJsonSchema(coercedValue, schema, { maxDepth });
  return {
    coerced: fixes.length > 0,
    value: coercedValue,
    fixes,
    validation,
  };
}

function formatSchemaErrorsCompact(errors, maxChars = 220) {
  if (!Array.isArray(errors) || errors.length === 0) return '';
  const parts = [];
  let len = 0;
  for (const err of errors.slice(0, 6)) {
    const piece = `${err.path || '$'}: ${err.reason || 'invalid'}`;
    if (len + piece.length + 2 > maxChars && parts.length > 0) break;
    parts.push(piece);
    len += piece.length + 2;
  }
  return parts.join('; ');
}

function buildContextXray({ contextEstimate, usage }) {
  const est = contextEstimate || {};
  const inputTok = usage.inputTokens > 0 ? usage.inputTokens : (est.estimatedInputTok || 0);
  const cachedTok = Math.max(0, usage.cachedTokens || 0);
  const reasoningTok = Math.max(0, usage.reasoningTokens || 0);
  const outputTok = Math.max(0, usage.outputTokens || 0);

  let systemTok = est.systemTok || 0;
  let skillTok = est.skillTok || 0;
  let workspaceTok = est.workspaceTok || 0;
  const estTotal = systemTok + skillTok + workspaceTok;
  if (inputTok > estTotal && inputTok > 0) {
    workspaceTok += inputTok - estTotal;
  }

  const cacheHitPct = inputTok > 0
    ? Math.min(100, Math.round((cachedTok / inputTok) * 1000) / 10)
    : null;
  const savedPct = cacheHitPct !== null
    ? Math.min(95, Math.max(0, Math.round(cacheHitPct)))
    : (systemTok > 0 && systemTok < 9000 ? 85 : 0);

  return {
    systemTok,
    skillTok,
    workspaceTok,
    inputTok,
    cachedTok,
    reasoningTok,
    outputTok,
    cacheHitPct,
    savedPct,
  };
}

function createStreamTap({ protocol = 'openai-responses', startTimeMs = Date.now(), initialContext = null, onEvent = null, now = () => Date.now() } = {}) {
  const utf8Decoder = new StringDecoder('utf8');
  let carry = '';
  let currentEventName = '';
  let dataLines = [];
  let bytesReceived = 0;
  let firstTokenAt = null;
  let lastTokenAt = null;
  let estimatedOutputChars = 0;
  let estimatedReasoningChars = 0;
  let actualModel = initialContext?.model || '';
  let currentPhase = 'THINKING';
  let outputTextBuffer = '';
  const maxOutputTextBuffer = 4096;
  let tailTextBuffer = '';
  const maxTailTextBuffer = 4096;
  let visibleOutputChars = 0;
  let thinkingChars = 0;
  let thinkingStartedAt = null;
  let thinkingEndedAt = null;
  const thinkingLoopDetector = createStreamLoopDetector({ tailMinLen: 12, tailRepeats: 4 });
  let brokenToolCalls = 0;
  let finishReason = '';
  let sawDoneFrame = false;
  let malformedTrailingFrame = false;

  function recordThinkingDelta(text, { feedLoop = true } = {}) {
    if (!text) return;
    const str = String(text);
    const ts = now();
    if (thinkingStartedAt === null) {
      thinkingStartedAt = ts;
    }
    thinkingChars += str.length;
    estimatedReasoningChars += str.length;
    if (feedLoop && !thinkingLoopDetector.getState().detected) {
      thinkingLoopDetector.push(str);
    }
  }

  function appendOutputText(delta) {
    if (!delta) return;
    const str = String(delta);
    if (thinkingStartedAt !== null && thinkingEndedAt === null) {
      thinkingEndedAt = now();
    }
    visibleOutputChars += str.length;
    if (outputTextBuffer.length < maxOutputTextBuffer) {
      outputTextBuffer += str.slice(0, maxOutputTextBuffer - outputTextBuffer.length);
    }
    tailTextBuffer += str;
    if (tailTextBuffer.length > maxTailTextBuffer) {
      tailTextBuffer = tailTextBuffer.slice(-maxTailTextBuffer);
    }
  }

  const usage = {
    inputTokens: 0,
    promptTokens: 0,
    uncachedInputTokens: 0,
    cachedTokens: 0,
    cacheWriteTokens: 0,
    reasoningTokens: 0,
    outputTokens: 0,
    provider: resolveUsageProvider({ protocol, model: initialContext?.model || '' }),
  };
  let anthropicRawInputSeen = false;
  let anthropicRawInput = 0;
  let anthropicCacheRead = 0;
  let anthropicCacheWrite = 0;

  const pendingCalls = new Map();
  const callAliases = new Map();
  const finalizedCallKeys = new Set();

  function resolveCall(keys) {
    const list = Array.isArray(keys) ? keys : [keys];
    for (const k of list) {
      if (k === undefined || k === null || k === '') continue;
      const str = String(k);
      if (pendingCalls.has(str)) return pendingCalls.get(str);
      const aliased = callAliases.get(str);
      if (aliased && pendingCalls.has(aliased)) return pendingCalls.get(aliased);
    }
    return null;
  }
  const toolCounts = new Map();
  const mcpMap = new Map();
  const fileOps = [];
  const observedFiles = [];
  const skillMap = new Map();

  for (const sk of initialContext?.activeSkills || []) {
    skillMap.set(sk.id, { ...sk });
  }

  function emit(type, payload) {
    if (typeof onEvent === 'function') {
      onEvent(type, payload);
    }
  }

  function markFirstToken() {
    const ts = now();
    if (firstTokenAt === null) {
      firstTokenAt = ts;
    }
    lastTokenAt = ts;
  }

  function computeMetrics() {
    const nowMs = now();
    const ttftMs = firstTokenAt !== null ? Math.max(0, Math.round(firstTokenAt - startTimeMs)) : null;
    const estOut = estimatedOutputChars > 0 ? Math.max(1, Math.ceil(estimatedOutputChars / 4)) : 0;
    const estReason = estimatedReasoningChars > 0 ? Math.max(1, Math.ceil(estimatedReasoningChars / 4)) : 0;
    const effectiveOutput = usage.outputTokens > 0 ? usage.outputTokens : (estOut + estReason);
    const effectiveReasoning = usage.reasoningTokens > 0 ? usage.reasoningTokens : estReason;
    const genWindowMs = firstTokenAt !== null
      ? Math.max(5, (lastTokenAt || nowMs) - firstTokenAt)
      : Math.max(5, nowMs - startTimeMs);
    const tps = effectiveOutput > 0
      ? Math.round((effectiveOutput / (genWindowMs / 1000)) * 10) / 10
      : 0;

    const effectivePrompt = usage.promptTokens || usage.inputTokens || initialContext?.contextEstimate?.estimatedInputTok || 0;
    const clampedCached = Math.min(effectivePrompt, Math.max(0, usage.cachedTokens || 0));
    const provider = usage.provider || resolveUsageProvider({ protocol, model: actualModel || initialContext?.model || '' });
    const mergedUsage = {
      inputTokens: effectivePrompt,
      promptTokens: effectivePrompt,
      uncachedInputTokens: Math.max(0, effectivePrompt - clampedCached - (usage.cacheWriteTokens || 0)),
      cachedTokens: clampedCached,
      cacheWriteTokens: Math.max(0, usage.cacheWriteTokens || 0),
      reasoningTokens: effectiveReasoning,
      outputTokens: effectiveOutput,
      totalTokens: effectivePrompt + effectiveOutput,
      provider,
    };
    const contextXray = buildContextXray({
      contextEstimate: initialContext?.contextEstimate,
      usage: mergedUsage,
    });

    const thinkingTokensEst = usage.reasoningTokens > 0
      ? usage.reasoningTokens
      : (thinkingChars > 0 ? Math.max(1, Math.ceil(thinkingChars / 4)) : 0);
    const thinkingDurationMs = thinkingStartedAt !== null
      ? Math.max(0, Math.round((thinkingEndedAt ?? nowMs) - thinkingStartedAt))
      : 0;
    const thinkingTps = thinkingTokensEst > 0 && thinkingDurationMs > 0
      ? Math.round((thinkingTokensEst / (Math.max(5, thinkingDurationMs) / 1000)) * 10) / 10
      : 0;
    const thinkingActive = Boolean(
      currentPhase === 'THINKING' &&
      thinkingChars > 0 &&
      visibleOutputChars === 0 &&
      toolCounts.size === 0 &&
      pendingCalls.size === 0
    );

    return {
      ttftMs,
      tps,
      bytes: bytesReceived,
      actualModel,
      phase: currentPhase,
      finishReason,
      usage: mergedUsage,
      contextXray,
      cacheHitPct: contextXray.cacheHitPct,
      thinking: {
        chars: thinkingChars,
        tokensEst: thinkingTokensEst,
        durationMs: thinkingDurationMs,
        tps: thinkingTps,
        active: thinkingActive,
      },
      tools: [...toolCounts.keys()],
      mcpTools: [...mcpMap.values()],
      fileOps: [...fileOps],
      activeSkills: [...skillMap.values()],
    };
  }

  function mergeSkillsFromTool(toolName, targetPath) {
    const hits = matchActiveSkills({
      text: `${toolName} ${targetPath}`,
      tools: [toolName],
      files: targetPath ? [targetPath] : [],
      model: actualModel,
      phase: currentPhase,
    });
    for (const sk of hits) {
      if (skillMap.has(sk.id)) {
        const existing = skillMap.get(sk.id);
        existing.hits += 1;
        existing.trigger = sk.trigger || existing.trigger;
      } else {
        skillMap.set(sk.id, { ...sk });
      }
    }
  }

  function registerToolStart(key, { name, server = '', argumentsText = '', aliases = [], id = '', callId = '', outputIndex = null, blockIndex = null }) {
    const cleanName = scrubText(String(name || '')).slice(0, 64);
    if (!cleanName) return;
    const primaryKey = String(key);
    let call = resolveCall([primaryKey, ...aliases]);
    if (!call) {
      call = {
        key: primaryKey,
        id: id ? String(id) : '',
        callId: callId ? String(callId) : '',
        outputIndex: outputIndex !== null && outputIndex !== undefined ? Number(outputIndex) : null,
        blockIndex: blockIndex !== null && blockIndex !== undefined ? Number(blockIndex) : null,
        name: cleanName,
        server: classifyMcpServer(cleanName, server),
        argumentsText: '',
        validJson: true,
        repaired: false,
        startedAt: now(),
      };
      pendingCalls.set(primaryKey, call);
    } else {
      if (cleanName && !call.name) {
        call.name = cleanName;
        call.server = classifyMcpServer(cleanName, server);
      }
      if (id && !call.id) call.id = String(id);
      if (callId && !call.callId) call.callId = String(callId);
      if (outputIndex !== null && outputIndex !== undefined && call.outputIndex === null) call.outputIndex = Number(outputIndex);
      if (blockIndex !== null && blockIndex !== undefined && call.blockIndex === null) call.blockIndex = Number(blockIndex);
    }
    callAliases.set(primaryKey, call.key);
    for (const alias of aliases) {
      if (alias !== undefined && alias !== null && alias !== '') {
        callAliases.set(String(alias), call.key);
      }
    }
    if (argumentsText && call.argumentsText.length < 16384) {
      call.argumentsText += argumentsText.slice(0, 16384 - call.argumentsText.length);
    }
    if (thinkingStartedAt !== null && thinkingEndedAt === null) {
      thinkingEndedAt = now();
    }
    currentPhase = 'TOOL_EXEC';
    markFirstToken();
    toolCounts.set(call.name, (toolCounts.get(call.name) || 0) + 1);

    const prevMcp = mcpMap.get(call.server);
    mcpMap.set(call.server, {
      server: call.server,
      tool: call.name,
      target: prevMcp?.target || actualModel || 'local',
      calls: (prevMcp?.calls || 0) + 1,
      latencyMs: Math.max(0, now() - call.startedAt),
      status: 'ACTIVE',
    });

    mergeSkillsFromTool(call.name, '');
    emit('tool', {
      tool: call.name,
      server: call.server,
      phase: 'TOOL_EXEC',
      metrics: computeMetrics(),
    });
  }

  function appendToolArgs(keys, delta) {
    if (!delta) return;
    const call = resolveCall(keys);
    if (!call) return;
    const str = String(delta);
    estimatedOutputChars += str.length;
    markFirstToken();
    if (call.argumentsText.length < 16384) {
      call.argumentsText += str.slice(0, 16384 - call.argumentsText.length);
    }
  }

  function finalizeToolCall(keys, explicitArgs = null) {
    const call = resolveCall(keys);
    if (!call || !call.name) return;
    if (finalizedCallKeys.has(call.key)) return;
    finalizedCallKeys.add(call.key);

    const rawArgs = typeof explicitArgs === 'string' && explicitArgs.length > 0
      ? explicitArgs
      : call.argumentsText;
    if (typeof explicitArgs === 'string' && explicitArgs.length > 0) {
      call.argumentsText = explicitArgs.slice(0, 16384);
    }
    const parsedArgs = typeof explicitArgs === 'object' && explicitArgs !== null
      ? explicitArgs
      : safeParseJson(rawArgs);
    if (typeof rawArgs === 'string' && rawArgs.trim().length > 0 && parsedArgs === null) {
      brokenToolCalls += 1;
      call.validJson = false;
    } else {
      call.validJson = true;
    }

    const action = classifyFileAction(call.name, parsedArgs);
    const targetPath = extractTargetPath(call.name, parsedArgs, rawArgs);
    const latencyMs = Math.max(0, now() - call.startedAt);

    if (targetPath && !observedFiles.includes(targetPath)) {
      observedFiles.push(targetPath);
    }

    const prevMcp = mcpMap.get(call.server);
    mcpMap.set(call.server, {
      server: call.server,
      tool: call.name,
      target: targetPath || prevMcp?.target || actualModel || 'local',
      calls: prevMcp?.calls || 1,
      latencyMs,
      status: 'DONE',
    });

    const fileOp = {
      action,
      path: targetPath,
      tool: call.name,
      server: call.server,
      diffSummary: `${call.name}`,
      ts: new Date(now()).toISOString(),
    };
    if (fileOps.length < 24) {
      fileOps.push(fileOp);
    }

    mergeSkillsFromTool(call.name, targetPath);
    emit('file_op', {
      fileOp,
      tool: call.name,
      server: call.server,
      metrics: computeMetrics(),
    });
  }

  function markToolCallRepaired(key, repairedText, parsedArgs = null) {
    const call = resolveCall([key]);
    if (!call) return false;
    if (!call.validJson && brokenToolCalls > 0) {
      brokenToolCalls -= 1;
    }
    call.argumentsText = String(repairedText || '').slice(0, 16384);
    call.validJson = true;
    call.repaired = true;
    const argsObj = parsedArgs && typeof parsedArgs === 'object' ? parsedArgs : safeParseJson(call.argumentsText);
    const targetPath = extractTargetPath(call.name, argsObj, call.argumentsText);
    if (targetPath && !observedFiles.includes(targetPath)) {
      observedFiles.push(targetPath);
    }
    if (targetPath) {
      const action = classifyFileAction(call.name, argsObj);
      const existingOp = [...fileOps].reverse().find((op) => op.tool === call.name);
      if (existingOp) {
        existingOp.path = targetPath;
        existingOp.action = action;
      }
      const prevMcp = mcpMap.get(call.server);
      if (prevMcp) {
        prevMcp.target = targetPath;
      }
      mergeSkillsFromTool(call.name, targetPath);
    }
    return true;
  }

  function ingestUsage(rawUsage) {
    if (!rawUsage || typeof rawUsage !== 'object') return;
    const detectedProvider = resolveUsageProvider({
      protocol,
      model: actualModel || initialContext?.model || '',
      rawUsage,
    });
    usage.provider = detectedProvider;

    const toNonNeg = (v) => {
      if (v === undefined || v === null || v === '') return null;
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? n : null;
    };

    // Dispatch extraction strictly by wire payload schema / protocol (never model name alone),
    // while keeping usage.provider = detectedProvider for cacheByProvider bucketing & savings weights.
    const hasAnthropicCacheKeys =
      rawUsage.cache_read_input_tokens !== undefined ||
      rawUsage.cache_creation_input_tokens !== undefined ||
      rawUsage.cache_creation !== undefined;
    const hasOpenAiSchemaKeys =
      rawUsage.prompt_tokens !== undefined ||
      rawUsage.prompt_tokens_details !== undefined ||
      rawUsage.input_tokens_details !== undefined;
    const hasAnthropicSchema =
      hasAnthropicCacheKeys ||
      (protocol === 'anthropic-messages' && !hasOpenAiSchemaKeys);

    // Anthropic Messages API: input_tokens is UNCACHED ONLY!
    // totalPromptTokens = input_tokens + cache_read_input_tokens + cache_creation_input_tokens
    if (hasAnthropicSchema) {
      const uncachedIn = toNonNeg(rawUsage.input_tokens);
      const cacheRead = toNonNeg(rawUsage.cache_read_input_tokens);
      let cacheWrite = toNonNeg(rawUsage.cache_creation_input_tokens);
      if (rawUsage.cache_creation && typeof rawUsage.cache_creation === 'object') {
        const w5m = toNonNeg(rawUsage.cache_creation.ephemeral_5m_input_tokens) || 0;
        const w1h = toNonNeg(rawUsage.cache_creation.ephemeral_1h_input_tokens) || 0;
        const subWrite = w5m + w1h;
        if (cacheWrite === null || subWrite > cacheWrite) {
          cacheWrite = subWrite;
        }
      }
      const output = toNonNeg(rawUsage.output_tokens);
      const reasoning = toNonNeg(rawUsage.reasoning_tokens);

      if (uncachedIn !== null) {
        anthropicRawInput = uncachedIn;
        anthropicRawInputSeen = true;
      }
      if (cacheRead !== null) anthropicCacheRead = cacheRead;
      if (cacheWrite !== null) anthropicCacheWrite = cacheWrite;
      if (anthropicRawInputSeen || anthropicCacheRead > 0 || anthropicCacheWrite > 0) {
        const totalPrompt = anthropicRawInput + anthropicCacheRead + anthropicCacheWrite;
        usage.promptTokens = totalPrompt;
        usage.inputTokens = totalPrompt;
        usage.uncachedInputTokens = anthropicRawInput;
        usage.cachedTokens = Math.min(totalPrompt, anthropicCacheRead);
        usage.cacheWriteTokens = anthropicCacheWrite;
      }
      if (output !== null) usage.outputTokens = output;
      if (reasoning !== null) usage.reasoningTokens = reasoning;
      return;
    }

    // Gemini native usageMetadata: promptTokenCount already includes cachedContentTokenCount
    const hasGeminiSchema =
      rawUsage.promptTokenCount !== undefined ||
      rawUsage.cachedContentTokenCount !== undefined ||
      rawUsage.candidatesTokenCount !== undefined ||
      rawUsage.thoughtsTokenCount !== undefined ||
      (protocol === 'google-gemini' && !hasOpenAiSchemaKeys);
    if (hasGeminiSchema) {
      const prompt = toNonNeg(rawUsage.promptTokenCount ?? rawUsage.prompt_tokens ?? rawUsage.input_tokens);
      const cached = toNonNeg(
        rawUsage.cachedContentTokenCount ??
        rawUsage.prompt_tokens_details?.cached_tokens ??
        rawUsage.input_tokens_details?.cached_tokens ??
        rawUsage.cached_tokens
      );
      const output = toNonNeg(rawUsage.candidatesTokenCount ?? rawUsage.completion_tokens ?? rawUsage.output_tokens);
      const reasoning = toNonNeg(
        rawUsage.thoughtsTokenCount ??
        rawUsage.completion_tokens_details?.reasoning_tokens ??
        rawUsage.output_tokens_details?.reasoning_tokens ??
        rawUsage.reasoning_tokens
      );
      if (prompt !== null) {
        usage.promptTokens = prompt;
        usage.inputTokens = prompt;
      }
      if (cached !== null) {
        usage.cachedTokens = usage.promptTokens > 0 ? Math.min(usage.promptTokens, cached) : cached;
      }
      if (output !== null) usage.outputTokens = output;
      if (reasoning !== null) usage.reasoningTokens = reasoning;
      return;
    }

    // DeepSeek: prompt_tokens already includes prompt_cache_hit_tokens (fallback hit + miss)
    if (
      rawUsage.prompt_cache_hit_tokens !== undefined ||
      rawUsage.prompt_cache_miss_tokens !== undefined
    ) {
      const hit = toNonNeg(rawUsage.prompt_cache_hit_tokens ?? rawUsage.prompt_tokens_details?.cached_tokens ?? rawUsage.cached_tokens);
      const miss = toNonNeg(rawUsage.prompt_cache_miss_tokens);
      let prompt = toNonNeg(rawUsage.prompt_tokens ?? rawUsage.input_tokens);
      if (prompt === null && (hit !== null || miss !== null)) {
        prompt = (hit || 0) + (miss || 0);
      }
      const output = toNonNeg(rawUsage.completion_tokens ?? rawUsage.output_tokens);
      const reasoning = toNonNeg(rawUsage.completion_tokens_details?.reasoning_tokens ?? rawUsage.reasoning_tokens);
      if (prompt !== null) {
        usage.promptTokens = prompt;
        usage.inputTokens = prompt;
      }
      if (hit !== null) {
        usage.cachedTokens = usage.promptTokens > 0 ? Math.min(usage.promptTokens, hit) : hit;
      }
      if (output !== null) usage.outputTokens = output;
      if (reasoning !== null) usage.reasoningTokens = reasoning;
      return;
    }

    // OpenAI Chat & Responses: prompt_tokens / input_tokens already include cached_tokens
    const input = toNonNeg(rawUsage.input_tokens ?? rawUsage.prompt_tokens);
    const output = toNonNeg(rawUsage.output_tokens ?? rawUsage.completion_tokens);
    const cached = toNonNeg(
      rawUsage.input_tokens_details?.cached_tokens ??
      rawUsage.prompt_tokens_details?.cached_tokens ??
      rawUsage.cached_tokens
    );
    const reasoning = toNonNeg(
      rawUsage.output_tokens_details?.reasoning_tokens ??
      rawUsage.completion_tokens_details?.reasoning_tokens ??
      rawUsage.reasoning_tokens
    );

    if (input !== null) {
      usage.promptTokens = input;
      usage.inputTokens = input;
    }
    if (output !== null) usage.outputTokens = output;
    if (cached !== null) {
      usage.cachedTokens = usage.promptTokens > 0 ? Math.min(usage.promptTokens, cached) : cached;
    }
    if (reasoning !== null) usage.reasoningTokens = reasoning;
  }

  function processEventPayload(eventName, payloadStr) {
    const trimmed = payloadStr.trim();
    if (!trimmed) return;
    if (trimmed === '[DONE]') {
      sawDoneFrame = true;
      return;
    }
    const obj = safeParseJson(trimmed);
    if (!obj || typeof obj !== 'object') {
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        malformedTrailingFrame = true;
      }
      return;
    }
    malformedTrailingFrame = false;

    const evType = String(obj.type || eventName || '');

    // --- OpenAI Responses SSE ---
    if (protocol === 'openai-responses' || evType.startsWith('response.')) {
      if (obj.response?.model) actualModel = scrubText(obj.response.model);
      if (obj.response?.usage) ingestUsage(obj.response.usage);
      if (obj.usage) ingestUsage(obj.usage);

      if (evType === 'response.output_item.added' && obj.item) {
        const item = obj.item;
        const primaryKey = String(item.id || item.call_id || obj.output_index || `item-${pendingCalls.size}`);
        const aliases = [item.id, item.call_id, obj.output_index !== undefined ? `idx:${obj.output_index}` : null].filter(Boolean);
        if (item.type === 'function_call' || item.type === 'custom_tool_call' || item.type === 'mcp_call') {
          registerToolStart(primaryKey, {
            name: item.name,
            server: item.server_label || '',
            argumentsText: typeof item.arguments === 'string' ? item.arguments : '',
            aliases,
            id: item.id || '',
            callId: item.call_id || '',
            outputIndex: obj.output_index ?? null,
          });
        } else if (item.type === 'reasoning') {
          currentPhase = 'THINKING';
          emit('phase', { phase: 'THINKING', metrics: computeMetrics() });
        }
        return;
      }

      if (evType === 'response.function_call_arguments.delta') {
        const keys = [obj.item_id, obj.call_id, obj.output_index !== undefined ? `idx:${obj.output_index}` : null].filter(Boolean);
        if (!resolveCall(keys) && obj.name) {
          registerToolStart(String(keys[0] || `fc-${pendingCalls.size}`), { name: obj.name, aliases: keys });
        }
        appendToolArgs(keys, obj.delta || '');
        emit('chunk', { phase: 'TOOL_EXEC', metrics: computeMetrics() });
        return;
      }

      if (evType === 'response.function_call_arguments.done') {
        const keys = [obj.item_id, obj.call_id, obj.output_index !== undefined ? `idx:${obj.output_index}` : null].filter(Boolean);
        if (!resolveCall(keys) && obj.name) {
          registerToolStart(String(keys[0] || `fc-${pendingCalls.size}`), {
            name: obj.name,
            argumentsText: obj.arguments || '',
            aliases: keys,
          });
        }
        finalizeToolCall(keys, obj.arguments || null);
        return;
      }

      if (evType === 'response.output_item.done' && obj.item) {
        const item = obj.item;
        if (item.type === 'function_call' || item.type === 'custom_tool_call' || item.type === 'mcp_call') {
          const keys = [item.id, item.call_id, obj.output_index !== undefined ? `idx:${obj.output_index}` : null].filter(Boolean);
          if (!resolveCall(keys)) {
            registerToolStart(String(keys[0] || `fc-${pendingCalls.size}`), {
              name: item.name,
              server: item.server_label || '',
              aliases: keys,
            });
          }
          finalizeToolCall(keys, item.arguments || null);
        }
        return;
      }

      if (evType === 'response.reasoning_summary_text.delta' || evType === 'response.reasoning.delta') {
        const delta = String(obj.delta || '');
        if (delta) {
          recordThinkingDelta(delta, { feedLoop: true });
          currentPhase = 'THINKING';
          markFirstToken();
          emit('chunk', { phase: 'THINKING', metrics: computeMetrics() });
        }
        return;
      }

      if (evType === 'response.output_text.delta') {
        const delta = String(obj.delta || '');
        if (delta) {
          estimatedOutputChars += delta.length;
          appendOutputText(delta);
          currentPhase = 'STREAMING';
          markFirstToken();
          emit('chunk', { phase: 'STREAMING', metrics: computeMetrics() });
        }
        return;
      }

      if (evType === 'response.completed' || evType === 'response.done' || evType === 'response.incomplete') {
        sawDoneFrame = true;
        if (obj.response?.incomplete_details?.reason) {
          finishReason = String(obj.response.incomplete_details.reason);
        } else if (evType === 'response.incomplete') {
          finishReason = 'length';
        }
        if (typeof obj.response?.output_text === 'string' && obj.response.output_text && outputTextBuffer.length === 0) {
          estimatedOutputChars += obj.response.output_text.length;
          appendOutputText(obj.response.output_text);
          if (currentPhase === 'THINKING') currentPhase = 'STREAMING';
          markFirstToken();
        }
        if (Array.isArray(obj.response?.output)) {
          obj.response.output.forEach((item, idx) => {
            if (item && (item.type === 'function_call' || item.type === 'custom_tool_call' || item.type === 'mcp_call')) {
              const keys = [item.id, item.call_id, `idx:${idx}`].filter(Boolean);
              if (!resolveCall(keys)) {
                registerToolStart(String(keys[0] || `fc-${idx}`), {
                  name: item.name,
                  server: item.server_label || '',
                  aliases: keys,
                });
              }
              finalizeToolCall(keys, item.arguments || null);
            } else if (item && item.type === 'message' && Array.isArray(item.content) && outputTextBuffer.length === 0) {
              const extracted = extractTextFromContent(item.content);
              if (extracted) {
                estimatedOutputChars += extracted.length;
                appendOutputText(extracted);
                markFirstToken();
              }
            }
          });
        }
        emit('usage', { metrics: computeMetrics() });
        return;
      }
    }

    // --- Anthropic Messages SSE ---
    if (protocol === 'anthropic-messages' || evType.startsWith('message_') || evType.startsWith('content_block_')) {
      if (evType === 'message_start' && obj.message) {
        if (obj.message.model) actualModel = scrubText(obj.message.model);
        if (obj.message.usage) ingestUsage(obj.message.usage);
        return;
      }

      if (evType === 'content_block_start' && obj.content_block) {
        const block = obj.content_block;
        const key = String(obj.index ?? block.id ?? pendingCalls.size);
        if (block.type === 'tool_use') {
          let initArgs = '';
          if (typeof block.input === 'string') {
            initArgs = block.input;
          } else if (block.input && typeof block.input === 'object' && Object.keys(block.input).length > 0) {
            initArgs = JSON.stringify(block.input);
          }
          registerToolStart(key, {
            name: block.name,
            argumentsText: initArgs,
            id: block.id || '',
            callId: block.id || '',
            blockIndex: obj.index ?? pendingCalls.size,
          });
        } else if (block.type === 'thinking') {
          currentPhase = 'THINKING';
          if (typeof block.thinking === 'string' && block.thinking) {
            recordThinkingDelta(block.thinking, { feedLoop: true });
            markFirstToken();
          } else if (thinkingStartedAt === null) {
            thinkingStartedAt = now();
          }
          emit('phase', { phase: 'THINKING', metrics: computeMetrics() });
        } else if (block.type === 'redacted_thinking') {
          if (typeof block.data === 'string' && block.data.length > 0) {
            recordThinkingDelta(block.data, { feedLoop: false });
            currentPhase = 'THINKING';
            markFirstToken();
            emit('phase', { phase: 'THINKING', metrics: computeMetrics() });
          }
        } else if (block.type === 'text') {
          currentPhase = 'STREAMING';
          if (block.text) {
            estimatedOutputChars += block.text.length;
            appendOutputText(block.text);
            markFirstToken();
          }
        }
        return;
      }

      if (evType === 'content_block_delta' && obj.delta) {
        const delta = obj.delta;
        const key = String(obj.index ?? '0');
        if (delta.type === 'text_delta' && typeof delta.text === 'string') {
          estimatedOutputChars += delta.text.length;
          appendOutputText(delta.text);
          currentPhase = 'STREAMING';
          markFirstToken();
          emit('chunk', { phase: 'STREAMING', metrics: computeMetrics() });
        } else if (delta.type === 'thinking_delta' && typeof delta.thinking === 'string') {
          recordThinkingDelta(delta.thinking, { feedLoop: true });
          currentPhase = 'THINKING';
          markFirstToken();
          emit('chunk', { phase: 'THINKING', metrics: computeMetrics() });
        } else if (delta.type === 'signature_delta') {
          // Cryptographic thinking signature delta: keep phase THINKING without polluting visible outputText
          currentPhase = 'THINKING';
        } else if (delta.type === 'input_json_delta' && typeof delta.partial_json === 'string') {
          appendToolArgs(key, delta.partial_json);
          emit('chunk', { phase: 'TOOL_EXEC', metrics: computeMetrics() });
        }
        return;
      }

      if (evType === 'content_block_stop') {
        const key = String(obj.index ?? '0');
        if (pendingCalls.has(key)) {
          finalizeToolCall(key);
        }
        return;
      }

      if (evType === 'message_delta') {
        if (obj.delta?.stop_reason) {
          finishReason = obj.delta.stop_reason === 'max_tokens' ? 'length' : String(obj.delta.stop_reason);
        }
        if (obj.usage) ingestUsage(obj.usage);
        emit('usage', { metrics: computeMetrics() });
        return;
      }
      if (evType === 'message_stop') {
        sawDoneFrame = true;
        return;
      }
      return;
    }

    // --- Google Gemini SSE / JSON candidates + usageMetadata ---
    if (protocol === 'google-gemini' || Array.isArray(obj.candidates) || obj.usageMetadata) {
      if (obj.modelVersion || obj.model) actualModel = scrubText(obj.modelVersion || obj.model);
      if (obj.usageMetadata) ingestUsage(obj.usageMetadata);
      if (Array.isArray(obj.candidates)) {
        for (const cand of obj.candidates) {
          const parts = Array.isArray(cand?.content?.parts) ? cand.content.parts : [];
          for (const part of parts) {
            if (!part || typeof part !== 'object') continue;
            if (part.thought && typeof part.text === 'string' && part.text) {
              recordThinkingDelta(part.text, { feedLoop: true });
              currentPhase = 'THINKING';
              markFirstToken();
              emit('chunk', { phase: 'THINKING', metrics: computeMetrics() });
            } else if (typeof part.text === 'string' && part.text) {
              estimatedOutputChars += part.text.length;
              appendOutputText(part.text);
              currentPhase = 'STREAMING';
              markFirstToken();
              emit('chunk', { phase: 'STREAMING', metrics: computeMetrics() });
            } else if (part.functionCall && part.functionCall.name) {
              const key = `gem-${pendingCalls.size}`;
              const argsText = typeof part.functionCall.args === 'string'
                ? part.functionCall.args
                : JSON.stringify(part.functionCall.args || {});
              registerToolStart(key, { name: part.functionCall.name, argumentsText: argsText });
              finalizeToolCall(key, argsText);
            }
          }
          if (cand?.finishReason) {
            const fr = String(cand.finishReason).toLowerCase();
            finishReason = fr === 'max_tokens' ? 'length' : (fr === 'safety' || fr === 'recitation' ? 'content_filter' : fr);
            sawDoneFrame = true;
          }
        }
      }
      if (obj.usageMetadata) emit('usage', { metrics: computeMetrics() });
      return;
    }

    // --- OpenAI Chat Completions SSE ---
    if (obj.model) actualModel = scrubText(obj.model);
    if (obj.usage) ingestUsage(obj.usage);

    if (Array.isArray(obj.choices)) {
      for (const choice of obj.choices) {
        const delta = choice?.delta;
        if (!delta || typeof delta !== 'object') continue;
        if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
          recordThinkingDelta(delta.reasoning_content, { feedLoop: true });
          currentPhase = 'THINKING';
          markFirstToken();
          emit('chunk', { phase: 'THINKING', metrics: computeMetrics() });
        }
        if (typeof delta.content === 'string' && delta.content) {
          estimatedOutputChars += delta.content.length;
          appendOutputText(delta.content);
          currentPhase = 'STREAMING';
          markFirstToken();
          emit('chunk', { phase: 'STREAMING', metrics: computeMetrics() });
        }
        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const key = String(tc.index ?? tc.id ?? '0');
            if (tc.function?.name) {
              registerToolStart(key, {
                name: tc.function.name,
                id: tc.id || '',
                callId: tc.id || '',
                outputIndex: tc.index ?? 0,
              });
            }
            if (tc.function?.arguments) {
              appendToolArgs(key, tc.function.arguments);
            }
          }
          emit('chunk', { phase: 'TOOL_EXEC', metrics: computeMetrics() });
        }
        if (choice.finish_reason) {
          finishReason = String(choice.finish_reason);
          sawDoneFrame = true;
        }
        if (choice.finish_reason === 'tool_calls') {
          for (const key of pendingCalls.keys()) {
            finalizeToolCall(key);
          }
        }
      }
    }
  }

  function flushFrame() {
    if (dataLines.length === 0) {
      currentEventName = '';
      return;
    }
    const payload = dataLines.join('\n');
    const evName = currentEventName;
    dataLines = [];
    currentEventName = '';
    processEventPayload(evName, payload);
  }

  function push(chunk) {
    if (!chunk) return;
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
    bytesReceived += buf.length;
    carry += utf8Decoder.write(buf);

    let newlineIndex;
    while ((newlineIndex = carry.indexOf('\n')) !== -1) {
      let line = carry.slice(0, newlineIndex);
      carry = carry.slice(newlineIndex + 1);
      if (line.endsWith('\r')) line = line.slice(0, -1);

      if (line === '') {
        flushFrame();
      } else if (line.startsWith(':')) {
        // SSE comment / heartbeat
      } else if (line.startsWith('event:')) {
        currentEventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        const val = line.slice(5);
        dataLines.push(val.startsWith(' ') ? val.slice(1) : val);
      }
    }
  }

  function finalize() {
    const tail = utf8Decoder.end();
    if (tail) carry += tail;
    if (carry.length > 0) {
      const line = carry.endsWith('\r') ? carry.slice(0, -1) : carry;
      carry = '';
      if (line.startsWith('data:')) {
        const val = line.slice(5);
        dataLines.push(val.startsWith(' ') ? val.slice(1) : val);
      }
    }
    flushFrame();
    for (const key of pendingCalls.keys()) {
      finalizeToolCall(key);
    }
    for (const sk of skillMap.values()) {
      sk.status = 'DONE';
    }
    return computeMetrics();
  }

  function checkAnomaly(isFinal = false) {
    return detectResponseAnomaly(outputTextBuffer, {
      isFinal: Boolean(isFinal),
      streamMode: !isFinal,
      hasToolCall: toolCounts.size > 0 || pendingCalls.size > 0,
      hasBrokenToolCall: brokenToolCalls > 0,
      hasReasoning: estimatedReasoningChars > 0 || usage.reasoningTokens > 0,
      reasoningTokens: usage.reasoningTokens,
      outputTokens: usage.outputTokens,
      requestedMaxTokens: initialContext?.requestedMaxTokens || 0,
      finishReason,
      sawDoneFrame,
      malformedTrailingFrame,
    });
  }

  function getToolCalls() {
    return [...pendingCalls.values()].map((c) => ({
      key: c.key,
      id: c.id || '',
      callId: c.callId || '',
      outputIndex: c.outputIndex,
      blockIndex: c.blockIndex,
      name: c.name,
      server: c.server,
      argumentsText: c.argumentsText,
      validJson: c.validJson,
      repaired: c.repaired,
      finalized: finalizedCallKeys.has(c.key),
    }));
  }

  function getBrokenToolCalls() {
    return getToolCalls().filter((c) => {
      if (typeof c.argumentsText !== 'string' || c.argumentsText.trim().length === 0) return false;
      return safeParseJson(c.argumentsText) === null;
    });
  }

  function getThinkingStats() {
    const nowMs = now();
    const tokensEst = usage.reasoningTokens > 0
      ? usage.reasoningTokens
      : (thinkingChars > 0 ? Math.max(1, Math.ceil(thinkingChars / 4)) : 0);
    const durationMs = thinkingStartedAt !== null
      ? Math.max(0, Math.round((thinkingEndedAt ?? nowMs) - thinkingStartedAt))
      : 0;
    const tps = tokensEst > 0 && durationMs > 0
      ? Math.round((tokensEst / (Math.max(5, durationMs) / 1000)) * 10) / 10
      : 0;
    return {
      chars: thinkingChars,
      tokensEst,
      durationMs,
      tps,
      active: Boolean(
        currentPhase === 'THINKING' &&
        thinkingChars > 0 &&
        visibleOutputChars === 0 &&
        toolCounts.size === 0 &&
        pendingCalls.size === 0
      ),
      loopState: thinkingLoopDetector.getState(),
    };
  }

  return {
    push,
    finalize,
    getMetrics: computeMetrics,
    getOutputText: () => outputTextBuffer,
    getTailText: (maxChars = 2400) => tailTextBuffer.slice(-Math.max(64, Number(maxChars) || 2400)),
    getVisibleOutputLength: () => visibleOutputChars,
    getOutputLength: () => estimatedOutputChars,
    getFinishReason: () => finishReason,
    getThinkingStats,
    checkThinkingLoop: () => thinkingLoopDetector.getState(),
    hasToolCalls: () => toolCounts.size > 0 || pendingCalls.size > 0,
    hasVerifiedToolCall: () => finalizedCallKeys.size > 0 && brokenToolCalls === 0,
    hasBrokenToolCalls: () => brokenToolCalls > 0 || getBrokenToolCalls().length > 0,
    getToolCalls,
    getBrokenToolCalls,
    markToolCallRepaired,
    sawDoneFrame: () => sawDoneFrame,
    hasReasoning: () => estimatedReasoningChars > 0,
    checkAnomaly,
  };
}

function inspectJsonResponse({ protocol = 'openai-responses', json = null, bytes = 0, startTimeMs = Date.now(), initialContext = null, now = () => Date.now() } = {}) {
  const tap = createStreamTap({ protocol, startTimeMs, initialContext, now });
  if (json && typeof json === 'object') {
    if (protocol === 'google-gemini' || Array.isArray(json.candidates) || json.usageMetadata) {
      tap.push(`data: ${JSON.stringify(json)}\n\n`);
    } else if (protocol === 'openai-responses' || Array.isArray(json.output)) {
      tap.push(`event: response.completed\ndata: ${JSON.stringify({ type: 'response.completed', response: json })}\n\n`);
    } else if (protocol === 'anthropic-messages' || Array.isArray(json.content)) {
      tap.push(`event: message_start\ndata: ${JSON.stringify({ type: 'message_start', message: { model: json.model, usage: json.usage } })}\n\n`);
      (json.content || []).forEach((block, idx) => {
        if (block?.type === 'tool_use') {
          tap.push(`event: content_block_start\ndata: ${JSON.stringify({ type: 'content_block_start', index: idx, content_block: block })}\n\n`);
          tap.push(`event: content_block_stop\ndata: ${JSON.stringify({ type: 'content_block_stop', index: idx })}\n\n`);
        } else if (block?.type === 'thinking' && block.thinking) {
          tap.push(`event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: idx, delta: { type: 'thinking_delta', thinking: block.thinking } })}\n\n`);
        } else if (block?.type === 'redacted_thinking' && block.data) {
          tap.push(`event: content_block_start\ndata: ${JSON.stringify({ type: 'content_block_start', index: idx, content_block: block })}\n\n`);
        } else if (block?.type === 'text' && block.text) {
          tap.push(`event: content_block_delta\ndata: ${JSON.stringify({ type: 'content_block_delta', index: idx, delta: { type: 'text_delta', text: block.text } })}\n\n`);
        }
      });
      if (json.usage || json.stop_reason) {
        tap.push(`event: message_delta\ndata: ${JSON.stringify({
          type: 'message_delta',
          delta: json.stop_reason ? { stop_reason: json.stop_reason } : {},
          ...(json.usage ? { usage: json.usage } : {}),
        })}\n\n`);
      }
    } else if (Array.isArray(json.choices)) {
      const msg = json.choices[0]?.message || {};
      const delta = {};
      if (msg.reasoning_content) delta.reasoning_content = msg.reasoning_content;
      if (msg.content) delta.content = msg.content;
      if (Array.isArray(msg.tool_calls)) {
        delta.tool_calls = msg.tool_calls.map((tc, idx) => ({ index: idx, id: tc.id, function: tc.function }));
      }
      tap.push(`data: ${JSON.stringify({ model: json.model, usage: json.usage, choices: [{ delta, finish_reason: json.choices[0]?.finish_reason || 'stop' }] })}\n\n`);
    }
  }
  const metrics = tap.finalize();
  if (bytes > metrics.bytes) metrics.bytes = bytes;
  metrics.outputText = tap.getOutputText();
  metrics.anomaly = tap.checkAnomaly(true);
  return metrics;
}

module.exports = {
  SENSITIVE_HEADER_NAMES,
  BUILTIN_SKILL_CATALOG,
  ANOMALY_TYPES,
  REFUSAL_PATTERNS,
  CACHE_SAVINGS_WEIGHTS,
  scrubText,
  scrubValue,
  scrubHeaders,
  redactUrl,
  estimateTokens,
  detectProtocol,
  detectClient,
  resolveUsageProvider,
  repairToolCallJson,
  createStreamLoopDetector,
  createToolDoomLoopDetector,
  computeSpliceOverlap,
  validateJsonSchema,
  coerceToJsonSchema,
  formatSchemaErrorsCompact,
  classifyMcpServer,
  classifyFileAction,
  extractTargetPath,
  extractExplicitSkills,
  matchActiveSkills,
  inspectRequest,
  detectResponseAnomaly,
  createResponseAnomalyDetector,
  createStreamTap,
  inspectJsonResponse,
};

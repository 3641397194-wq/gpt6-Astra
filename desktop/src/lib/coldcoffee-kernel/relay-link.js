'use strict';

const http = require('node:http');
const https = require('node:https');
const { URL } = require('node:url');
const { scrubText, scrubValue, redactUrl } = require('./wire-inspector');
const { isLoopbackHost, buildUpstreamUrl } = require('./protocol-router');

const OFFICIAL_RELAY_DOMAIN = 'coldcoffeeai.com';
const DEFAULT_LOCAL_SKILLS_COUNT = 105;
const OFFICIAL_TOKEN_SAVED_PCT = 85.8;

const FLAGSHIP_LINE_SPECS = Object.freeze([
  Object.freeze({
    id: 'gpt-6-workflow',
    label: 'GPT-6.x 满血工作流',
    shortLabel: 'GPT-6.3 Astra',
    tone: 'violet',
    pattern: /(?:^|[^a-z])(?:gpt-?6|gpt-?5|astra|sol\b|codex|o3|o4|chatgpt)/i,
    fallbackModel: 'gpt-6.3-astra',
  }),
  Object.freeze({
    id: 'blue-team-direct',
    label: '蓝队无拦截专线',
    shortLabel: '蓝队无拦截',
    tone: 'crimson',
    pattern: /(?:blue[-_]?team|unrestricted|no[-_]?refusal|direct[-_]?sec|strike|pentest|audit|reverse|cyber|蓝队|无拦截)/i,
    fallbackModel: 'gpt-6.3-astra-direct',
  }),
  Object.freeze({
    id: 'claude-fable',
    label: 'Claude Fable 5.2',
    shortLabel: 'Fable 5.2',
    tone: 'violet',
    pattern: /(?:claude|fable|sonnet|opus|haiku)/i,
    fallbackModel: 'claude-fable-5.2',
  }),
  Object.freeze({
    id: 'gemini-4',
    label: 'Gemini 4',
    shortLabel: 'Gemini 4',
    tone: 'cyan',
    pattern: /(?:gemini|gemma)/i,
    fallbackModel: 'gemini-4',
  }),
  Object.freeze({
    id: 'cn-flagship',
    label: 'DeepSeek/Kimi/GLM/MiniMax 国模全系',
    shortLabel: '国模全系',
    tone: 'emerald',
    pattern: /(?:deepseek|kimi|moonshot|glm-?|chatglm|zhipu|minimax|qwen|doubao|ernie|yi-)/i,
    fallbackModel: 'glm-5.4',
  }),
  Object.freeze({
    id: 'vision-video',
    label: '视觉/视频',
    shortLabel: '视觉/视频',
    tone: 'gold',
    pattern: /(?:vision|video|sora|veo|imagen|kling|flux|midjourney|dall-?e|grok-?imagine|seedance|vidu|wan-?\d|mj-)/i,
    fallbackModel: 'veo-3-vision',
  }),
]);

function round1(value) {
  return Math.round(value * 10) / 10;
}

function detectColdCoffeeRelay(baseUrl, { officialHosts = [] } = {}) {
  const raw = String(baseUrl || '').trim();
  if (!raw) {
    return {
      isOfficial: false,
      tier: 'unconfigured',
      brand: 'Standby',
      host: '',
      baseUrl: '',
      officialDomain: OFFICIAL_RELAY_DOMAIN,
    };
  }
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return {
      isOfficial: false,
      tier: 'invalid',
      brand: 'Generic Relay',
      host: '',
      baseUrl: redactUrl(raw),
      officialDomain: OFFICIAL_RELAY_DOMAIN,
    };
  }
  const hostname = String(parsed.hostname || '').toLowerCase();
  const extraHosts = new Set(
    (Array.isArray(officialHosts) ? officialHosts : [])
      .map((h) => String(h || '').trim().toLowerCase())
      .filter(Boolean)
  );
  const isOfficialHost =
    hostname === OFFICIAL_RELAY_DOMAIN ||
    hostname.endsWith(`.${OFFICIAL_RELAY_DOMAIN}`) ||
    extraHosts.has(hostname);

  return {
    isOfficial: isOfficialHost,
    tier: isOfficialHost ? 'official' : 'generic',
    brand: isOfficialHost ? 'ColdCoffee Relay' : 'Generic Relay',
    host: hostname,
    baseUrl: redactUrl(raw.replace(/\/+$/, '')),
    officialDomain: OFFICIAL_RELAY_DOMAIN,
  };
}

function classifyRelayLine(modelId) {
  const id = String(modelId || '').trim();
  if (!id) return null;
  // Check blue-team direct before generic gpt-6 so dedicated direct/unrestricted aliases map cleanly
  const blueSpec = FLAGSHIP_LINE_SPECS[1];
  if (blueSpec.pattern.test(id)) return blueSpec;
  // Check vision/video before gemini so veo/imagen land in vision/video
  const visionSpec = FLAGSHIP_LINE_SPECS[5];
  if (visionSpec.pattern.test(id)) return visionSpec;

  for (const spec of FLAGSHIP_LINE_SPECS) {
    if (spec.id === 'blue-team-direct' || spec.id === 'vision-video') continue;
    if (spec.pattern.test(id)) return spec;
  }
  return null;
}

function groupRelayModels(rawModels = [], activeModel = '') {
  const cleanIds = [];
  const seen = new Set();
  for (const entry of Array.isArray(rawModels) ? rawModels : []) {
    const id = typeof entry === 'string'
      ? entry.trim()
      : String(entry?.id || entry?.model || '').trim();
    if (!id || id === '*' || seen.has(id)) continue;
    seen.add(id);
    cleanIds.push(scrubText(id).slice(0, 96));
  }

  const buckets = new Map(FLAGSHIP_LINE_SPECS.map((spec) => [spec.id, []]));
  const otherModels = [];

  for (const modelId of cleanIds) {
    const matched = classifyRelayLine(modelId);
    if (matched) {
      buckets.get(matched.id).push(modelId);
    } else {
      otherModels.push(modelId);
    }
  }

  const lines = FLAGSHIP_LINE_SPECS.map((spec) => {
    const models = buckets.get(spec.id) || [];
    return {
      id: spec.id,
      label: spec.label,
      shortLabel: spec.shortLabel,
      tone: spec.tone,
      count: models.length,
      available: models.length > 0,
      defaultModel: models[0] || spec.fallbackModel,
      models: models.slice(0, 32),
      active: Boolean(activeModel && models.includes(activeModel)),
    };
  });

  if (otherModels.length > 0) {
    lines.push({
      id: 'general-models',
      label: '其他兼容模型',
      shortLabel: '其他模型',
      tone: 'slate',
      count: otherModels.length,
      available: true,
      defaultModel: otherModels[0],
      models: otherModels.slice(0, 32),
      active: Boolean(activeModel && otherModels.includes(activeModel)),
    });
  }

  return {
    models: cleanIds.slice(0, 256),
    flagshipLines: lines,
  };
}

function defaultHttpGetJson(targetUrl, { headers = {}, timeoutMs = 8000 } = {}) {
  return new Promise((resolve, reject) => {
    const transport = targetUrl.protocol === 'https:' ? https : http;
    let settled = false;
    const req = transport.request(
      {
        protocol: targetUrl.protocol,
        hostname: targetUrl.hostname,
        port: targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80),
        path: `${targetUrl.pathname}${targetUrl.search}`,
        method: 'GET',
        headers,
      },
      (res) => {
        const chunks = [];
        let total = 0;
        const maxBytes = 2 * 1024 * 1024;
        res.on('data', (chunk) => {
          if (total < maxBytes) {
            const remain = maxBytes - total;
            chunks.push(chunk.length > remain ? chunk.subarray(0, remain) : chunk);
            total += Math.min(chunk.length, remain);
          }
        });
        res.on('end', () => {
          if (settled) return;
          settled = true;
          const text = Buffer.concat(chunks, total).toString('utf8');
          let json = null;
          try { json = JSON.parse(text); } catch { json = null; }
          resolve({
            ok: (res.statusCode || 0) >= 200 && (res.statusCode || 0) < 300,
            status: res.statusCode || 0,
            headers: res.headers || {},
            text,
            json,
          });
        });
        res.on('error', (err) => {
          if (settled) return;
          settled = true;
          reject(err);
        });
      }
    );

    req.setTimeout(timeoutMs, () => {
      const err = new Error(`Relay probe timeout after ${timeoutMs}ms`);
      err.code = 'ETIMEDOUT';
      req.destroy(err);
    });
    req.once('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
    req.end();
  });
}

async function fetchModelsWithImpl(targetUrl, { apiKey = '', fetchImpl = null, timeoutMs = 8000, extraHeaders = {} } = {}) {
  const headers = {
    Accept: 'application/json',
    'User-Agent': 'ColdCoffee-Native-Kernel/5.8.0',
    ...extraHeaders,
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  if (typeof fetchImpl === 'function') {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    if (timer && typeof timer.unref === 'function') timer.unref();
    try {
      const res = await fetchImpl(targetUrl.toString(), {
        method: 'GET',
        headers,
        signal: controller?.signal,
      });
      const text = typeof res.text === 'function' ? await res.text() : '';
      let json = null;
      if (text) {
        try { json = JSON.parse(text); } catch { json = null; }
      } else if (typeof res.json === 'function') {
        try { json = await res.json(); } catch { json = null; }
      }
      const resHeaders = {};
      if (res.headers && typeof res.headers.forEach === 'function') {
        res.headers.forEach((v, k) => { resHeaders[String(k).toLowerCase()] = String(v); });
      } else if (res.headers && typeof res.headers === 'object') {
        for (const [k, v] of Object.entries(res.headers)) {
          resHeaders[String(k).toLowerCase()] = Array.isArray(v) ? v.join(', ') : String(v);
        }
      }
      return {
        ok: Boolean(res.ok || ((res.status || 0) >= 200 && (res.status || 0) < 300)),
        status: Number(res.status) || 0,
        headers: resHeaders,
        text,
        json,
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  return defaultHttpGetJson(targetUrl, { headers, timeoutMs });
}

class ColdCoffeeRelayLink {
  constructor(options = {}) {
    this.localSkillsCount = Math.max(0, Number(options.localSkillsCount) || DEFAULT_LOCAL_SKILLS_COUNT);
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();
    this._onEvent = typeof options.onEvent === 'function' ? options.onEvent : null;

    this._state = {
      linked: false,
      isOfficial: false,
      tier: 'unconfigured',
      brand: 'Standby',
      host: '',
      baseUrl: '',
      rttMs: null,
      lastProbeAt: null,
      lastError: null,
      activeModel: '',
      activeLineId: '',
      activeLineLabel: '',
      models: [],
      flagshipLines: groupRelayModels([]).flagshipLines,
      probeCount: 0,
      switchCount: 0,
    };
  }

  setEventListener(fn) {
    this._onEvent = typeof fn === 'function' ? fn : null;
  }

  _emit(type, payload) {
    if (!this._onEvent) return;
    try {
      this._onEvent(type, scrubValue(payload));
    } catch {
      // listener failure must not break relay linkage
    }
  }

  _buildSynergy() {
    const synced = Boolean(this._state.isOfficial && this._state.linked);
    const tokenSavedPct = synced ? OFFICIAL_TOKEN_SAVED_PCT : 0;
    return {
      cloudWorkflowSynced: synced,
      localSkillsCount: this.localSkillsCount,
      tokenSavedPct,
      cacheOptimized: synced,
      antiRefusalDirect: synced,
      label: synced
        ? `云端内置工作流 × 本机 ${this.localSkillsCount} 技能协同 · KV 缓存命中 · -${tokenSavedPct}% Token`
        : `通用 OpenAI 兼容通道 · 本机 ${this.localSkillsCount} 技能就绪`,
    };
  }

  relayStatus() {
    const st = this._state;
    const synergy = this._buildSynergy();
    let badge = 'STANDBY';
    if (st.linked && st.isOfficial) {
      badge = `COLDCOFFEE RELAY LINKED · ${st.host || OFFICIAL_RELAY_DOMAIN}`;
    } else if (st.linked) {
      badge = `GENERIC RELAY · ${st.host || 'custom'}`;
    } else if (st.isOfficial && st.host) {
      badge = `COLDCOFFEE RELAY READY · ${st.host}`;
    }

    return scrubValue({
      ok: true,
      linked: st.linked,
      isOfficial: st.isOfficial,
      tier: st.tier,
      brand: st.brand,
      host: st.host,
      baseUrl: st.baseUrl,
      officialDomain: OFFICIAL_RELAY_DOMAIN,
      badge,
      rttMs: st.rttMs,
      lastProbeAt: st.lastProbeAt,
      lastError: st.lastError,
      modelCount: st.models.length,
      activeModel: st.activeModel,
      activeLineId: st.activeLineId,
      activeLineLabel: st.activeLineLabel,
      flagshipLines: st.flagshipLines.map((line) => ({
        ...line,
        models: [...line.models],
      })),
      models: [...st.models],
      synergy,
      probeCount: st.probeCount,
      switchCount: st.switchCount,
    });
  }

  syncFromRoutes(routes = []) {
    if (!Array.isArray(routes) || routes.length === 0) return this.relayStatus();
    const enabled = routes.filter((r) => r && r.enabled !== false && r.baseUrl);
    if (enabled.length === 0) return this.relayStatus();

    const official = enabled.find((r) => detectColdCoffeeRelay(r.baseUrl).isOfficial);
    const chosen = official || enabled[0];
    const detected = detectColdCoffeeRelay(chosen.baseUrl);

    if (!this._state.baseUrl || official) {
      this._state.isOfficial = detected.isOfficial;
      this._state.tier = detected.tier;
      this._state.brand = detected.brand;
      this._state.host = detected.host;
      this._state.baseUrl = detected.baseUrl;
    }
    return this.relayStatus();
  }

  async probeRelay({
    baseUrl,
    apiKey = '',
    fetchImpl = null,
    timeoutMs = 8000,
    localSkillsCount = null,
    officialHosts = [],
  } = {}) {
    if (
      localSkillsCount !== null &&
      localSkillsCount !== undefined &&
      Number.isFinite(Number(localSkillsCount)) &&
      Number(localSkillsCount) >= 0
    ) {
      this.localSkillsCount = Number(localSkillsCount);
    }

    const effectiveBase = String(baseUrl || this._state.baseUrl || '').trim();
    if (!effectiveBase) {
      throw new Error('probeRelay requires a valid baseUrl');
    }

    const detected = detectColdCoffeeRelay(effectiveBase, { officialHosts });
    const targetUrl = buildUpstreamUrl(effectiveBase, '/v1/models');
    const startedNs = process.hrtime.bigint();
    const startedAtMs = this.now();

    let response;
    try {
      response = await fetchModelsWithImpl(targetUrl, {
        apiKey: String(apiKey || ''),
        fetchImpl,
        timeoutMs: Math.max(500, Number(timeoutMs) || 8000),
      });
    } catch (err) {
      const elapsedMs = round1(Number(process.hrtime.bigint() - startedNs) / 1e6);
      const cleanErr = scrubText(err?.message || 'relay-probe-failed');
      this._state.linked = false;
      this._state.isOfficial = detected.isOfficial;
      this._state.tier = detected.tier;
      this._state.brand = detected.brand;
      this._state.host = detected.host;
      this._state.baseUrl = detected.baseUrl;
      this._state.rttMs = elapsedMs;
      this._state.lastProbeAt = new Date(this.now()).toISOString();
      this._state.lastError = cleanErr;
      this._state.probeCount += 1;

      const status = this.relayStatus();
      this._emit('relay:probe', {
        ok: false,
        linked: false,
        isOfficial: status.isOfficial,
        host: status.host,
        rttMs: status.rttMs,
        error: cleanErr,
        relayLink: status,
      });
      return status;
    }

    const rttMs = Math.max(0, round1(Number(process.hrtime.bigint() - startedNs) / 1e6));
    const relayHeader = String(response.headers?.['x-coldcoffee-relay'] || '').trim().toLowerCase();
    const relayHostHeader = String(response.headers?.['x-coldcoffee-relay-host'] || '').trim().toLowerCase();
    const loopbackOfficialHandshake =
      isLoopbackHost(detected.host) && (relayHeader === 'official' || relayHeader === 'coldcoffee');

    const isOfficial = detected.isOfficial || loopbackOfficialHandshake;
    const hostDisplay = loopbackOfficialHandshake && relayHostHeader
      ? scrubText(relayHostHeader).slice(0, 64)
      : (loopbackOfficialHandshake ? OFFICIAL_RELAY_DOMAIN : detected.host);

    const rawList = Array.isArray(response.json?.data)
      ? response.json.data
      : Array.isArray(response.json?.models)
        ? response.json.models
        : [];

    const activeBefore = this._state.activeModel;
    const grouped = groupRelayModels(rawList, activeBefore);

    let nextActiveModel = activeBefore;
    if (!nextActiveModel || (grouped.models.length > 0 && !grouped.models.includes(nextActiveModel))) {
      const firstLineWithModels = grouped.flagshipLines.find((l) => l.count > 0);
      nextActiveModel = firstLineWithModels?.defaultModel || grouped.models[0] || '';
    }
    const regrouped = groupRelayModels(grouped.models, nextActiveModel);
    const activeLine = regrouped.flagshipLines.find((l) => l.active) || null;

    this._state.linked = Boolean(response.ok);
    this._state.isOfficial = isOfficial;
    this._state.tier = isOfficial ? 'official' : 'generic';
    this._state.brand = isOfficial ? 'ColdCoffee Relay' : 'Generic Relay';
    this._state.host = hostDisplay;
    this._state.baseUrl = detected.baseUrl;
    this._state.rttMs = rttMs;
    this._state.lastProbeAt = new Date(Math.max(startedAtMs, this.now())).toISOString();
    this._state.lastError = response.ok ? null : scrubText(`HTTP ${response.status}: ${response.text.slice(0, 140)}`);
    this._state.models = regrouped.models;
    this._state.flagshipLines = regrouped.flagshipLines;
    this._state.activeModel = nextActiveModel;
    this._state.activeLineId = activeLine?.id || '';
    this._state.activeLineLabel = activeLine?.label || '';
    this._state.probeCount += 1;

    const status = this.relayStatus();
    this._emit('relay:probe', {
      ok: response.ok,
      statusCode: response.status,
      linked: status.linked,
      isOfficial: status.isOfficial,
      host: status.host,
      rttMs: status.rttMs,
      modelCount: status.modelCount,
      synergy: status.synergy,
      relayLink: status,
    });

    if (status.linked && status.isOfficial) {
      this._emit('relay:linked', {
        host: status.host,
        brand: status.brand,
        badge: status.badge,
        rttMs: status.rttMs,
        modelCount: status.modelCount,
        activeModel: status.activeModel,
        synergy: status.synergy,
        relayLink: status,
      });
    }

    return status;
  }

  switchRelayModel(modelId, { lineId = '' } = {}) {
    const requestedModel = scrubText(String(modelId || '').trim()).slice(0, 96);
    const requestedLine = scrubText(String(lineId || '').trim()).slice(0, 64);

    let resolvedModel = requestedModel;
    let matchedLine = null;

    if (!resolvedModel && requestedLine) {
      matchedLine = this._state.flagshipLines.find((l) => l.id === requestedLine) || null;
      if (matchedLine) {
        resolvedModel = matchedLine.defaultModel;
      }
    }

    if (!resolvedModel) {
      throw new Error('switchRelayModel requires a non-empty modelId or valid lineId');
    }

    const previousModel = this._state.activeModel;
    this._state.activeModel = resolvedModel;
    if (resolvedModel && !this._state.models.includes(resolvedModel)) {
      this._state.models = [resolvedModel, ...this._state.models].slice(0, 256);
    }

    const regrouped = groupRelayModels(this._state.models, resolvedModel);
    this._state.flagshipLines = regrouped.flagshipLines;

    matchedLine =
      (requestedLine && this._state.flagshipLines.find((l) => l.id === requestedLine)) ||
      this._state.flagshipLines.find((l) => l.active) ||
      null;
    if (matchedLine) {
      for (const line of this._state.flagshipLines) {
        line.active = line.id === matchedLine.id;
      }
    }
    this._state.activeLineId = matchedLine?.id || '';
    this._state.activeLineLabel = matchedLine?.label || '';
    this._state.switchCount += 1;

    const status = this.relayStatus();
    this._emit('relay:model_switch', {
      modelId: resolvedModel,
      previousModel,
      lineId: status.activeLineId,
      lineLabel: status.activeLineLabel,
      host: status.host,
      isOfficial: status.isOfficial,
      linked: status.linked,
      rttMs: status.rttMs,
      synergy: status.synergy,
      relayLink: status,
    });

    return scrubValue({
      ok: true,
      modelId: resolvedModel,
      previousModel,
      lineId: status.activeLineId,
      lineLabel: status.activeLineLabel,
      relayLink: status,
    });
  }
}

module.exports = {
  OFFICIAL_RELAY_DOMAIN,
  DEFAULT_LOCAL_SKILLS_COUNT,
  OFFICIAL_TOKEN_SAVED_PCT,
  FLAGSHIP_LINE_SPECS,
  detectColdCoffeeRelay,
  classifyRelayLine,
  groupRelayModels,
  ColdCoffeeRelayLink,
};

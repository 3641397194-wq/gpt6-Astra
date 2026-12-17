'use strict';

const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const { scrubText, scrubValue } = require('./wire-inspector');

const PHASES = Object.freeze({
  QUEUED: 'QUEUED',
  THINKING: 'THINKING',
  TOOL_EXEC: 'TOOL_EXEC',
  STREAMING: 'STREAMING',
  RETRY: 'RETRY',
  DONE: 'DONE',
  ERROR: 'ERROR',
});

const DEFAULT_MCP_SERVERS = Object.freeze([
  'Workbench MCP',
  'IDA Pro MCP',
  'REA Runtime',
  'Shell / File Patch',
]);

function round1(value) {
  return Math.round(value * 10) / 10;
}

class SessionScheduler extends EventEmitter {
  constructor(options = {}) {
    super();
    this.maxEvents = Math.max(16, Number(options.maxEvents) || 200);
    this.maxSessions = Math.max(8, Number(options.maxSessions) || 64);
    this.chunkEventMinIntervalMs = Math.max(0, Number(options.chunkEventMinIntervalMs ?? 40));
    this.now = typeof options.now === 'function' ? options.now : () => Date.now();

    this._sessionSeq = 0;
    this._eventSeq = 0;
    this._sessions = new Map();
    this._sessionOrder = [];
    this._events = [];

    this._totals = {
      totalRequests: 0,
      completedSessions: 0,
      failedSessions: 0,
      totalFailovers: 0,
      totalInputTokens: 0,
      totalCachedTokens: 0,
      totalReasoningTokens: 0,
      totalOutputTokens: 0,
      ttftSumMs: 0,
      ttftCount: 0,
      latencySumMs: 0,
      latencyCount: 0,
      peakTps: 0,
    };
  }

  _evictIfNeeded() {
    while (this._sessionOrder.length > this.maxSessions) {
      // Prefer evicting the oldest completed session so active concurrent sessions stay tracked
      let victimIdx = this._sessionOrder.findIndex((id) => this._sessions.get(id)?.done === true);
      if (victimIdx === -1) victimIdx = 0;
      const [victimId] = this._sessionOrder.splice(victimIdx, 1);
      this._sessions.delete(victimId);
    }
  }

  _pushEvent(type, payload = {}) {
    this._eventSeq += 1;
    const entry = scrubValue({
      seq: this._eventSeq,
      type: String(type || 'kernel:event'),
      ts: new Date(this.now()).toISOString(),
      ...payload,
    });
    this._events.push(entry);
    if (this._events.length > this.maxEvents) {
      this._events.shift();
    }
    this.emit('event', entry);
    return entry;
  }

  _projectSession(session) {
    return {
      sessionId: session.sessionId,
      seq: session.seq,
      client: session.client,
      protocol: session.protocol,
      endpoint: session.endpoint,
      model: session.model,
      actualModel: session.actualModel || session.model,
      routeId: session.routeId,
      routeName: session.routeName,
      reasoningEffort: session.reasoningEffort,
      phase: session.phase,
      activeSkills: session.activeSkills.map((sk) => ({ ...sk })),
      activeTools: [...session.activeTools],
      mcpTools: session.mcpTools.map((m) => ({ ...m })),
      fileOps: session.fileOps.map((op) => ({ ...op })),
      usage: { ...session.usage },
      contextXray: { ...session.contextXray },
      tps: session.tps,
      ttftMs: session.ttftMs,
      latencyMs: session.latencyMs,
      bytes: session.bytes,
      statusCode: session.statusCode,
      retries: session.retries,
      attempts: session.attempts.map((a) => ({ ...a })),
      progressPct: session.progressPct,
      error: session.error,
      startedAt: session.startedAtIso,
      updatedAt: session.updatedAtIso,
      completedAt: session.completedAtIso,
      done: session.done,
    };
  }

  createSession({
    client = 'AI Client',
    protocol = 'openai-responses',
    endpoint = '/v1/responses',
    model = '',
    reasoningEffort = 'MEDIUM',
    activeSkills = [],
    declaredTools = [],
    contextEstimate = null,
  } = {}) {
    this._sessionSeq += 1;
    this._totals.totalRequests += 1;
    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();
    const sessionId = `sess-${this._sessionSeq}-${crypto.randomBytes(3).toString('hex')}`;
    const est = contextEstimate || { systemTok: 0, skillTok: 0, workspaceTok: 0, estimatedInputTok: 0 };

    const session = {
      sessionId,
      seq: this._sessionSeq,
      client: scrubText(client).slice(0, 48) || 'AI Client',
      protocol: scrubText(protocol).slice(0, 32),
      endpoint: scrubText(endpoint).slice(0, 64),
      model: scrubText(model).slice(0, 96),
      actualModel: scrubText(model).slice(0, 96),
      routeId: '',
      routeName: '',
      reasoningEffort: scrubText(reasoningEffort).slice(0, 16) || 'MEDIUM',
      phase: PHASES.QUEUED,
      activeSkills: Array.isArray(activeSkills) ? activeSkills.slice(0, 8).map((s) => ({ ...s })) : [],
      activeTools: [],
      declaredTools: Array.isArray(declaredTools) ? declaredTools.slice(0, 32) : [],
      mcpTools: [],
      fileOps: [],
      usage: {
        inputTokens: est.estimatedInputTok || 0,
        cachedTokens: 0,
        reasoningTokens: 0,
        outputTokens: 0,
        totalTokens: est.estimatedInputTok || 0,
      },
      contextXray: {
        systemTok: est.systemTok || 0,
        skillTok: est.skillTok || 0,
        workspaceTok: est.workspaceTok || 0,
        inputTok: est.estimatedInputTok || 0,
        cachedTok: 0,
        reasoningTok: 0,
        outputTok: 0,
        cacheHitPct: null,
        savedPct: est.systemTok > 0 && est.systemTok < 9000 ? 85 : 0,
      },
      tps: 0,
      ttftMs: null,
      latencyMs: 0,
      bytes: 0,
      statusCode: 0,
      retries: 0,
      attempts: [],
      progressPct: 6,
      error: null,
      startedAtMs: nowMs,
      startedAtIso: nowIso,
      updatedAtMs: nowMs,
      updatedAtIso: nowIso,
      completedAtMs: null,
      completedAtIso: null,
      lastChunkEventAtMs: 0,
      done: false,
    };

    this._sessions.set(sessionId, session);
    this._sessionOrder.push(sessionId);
    this._evictIfNeeded();

    const projected = this._projectSession(session);
    this._pushEvent('session:start', {
      sessionId,
      phase: session.phase,
      client: session.client,
      model: session.model,
      protocol: session.protocol,
      routeId: '',
      session: projected,
    });
    return projected;
  }

  getSession(sessionId) {
    const session = this._sessions.get(sessionId);
    return session ? this._projectSession(session) : null;
  }

  beginAttempt(sessionId, route, { isRetry = false } = {}) {
    const session = this._sessions.get(sessionId);
    if (!session) return null;
    const nowMs = this.now();
    session.routeId = scrubText(route?.id || '').slice(0, 64);
    session.routeName = scrubText(route?.name || route?.id || '').slice(0, 64);
    session.updatedAtMs = nowMs;
    session.updatedAtIso = new Date(nowMs).toISOString();

    if (isRetry) {
      session.retries += 1;
      session.phase = PHASES.RETRY;
      session.progressPct = Math.max(session.progressPct, 20);
      this._pushEvent('session:retry', {
        sessionId,
        phase: session.phase,
        client: session.client,
        model: session.actualModel || session.model,
        routeId: session.routeId,
        retries: session.retries,
        session: this._projectSession(session),
      });
    } else {
      session.phase = PHASES.THINKING;
      session.progressPct = Math.max(session.progressPct, 16);
      this._pushEvent('session:phase', {
        sessionId,
        phase: session.phase,
        client: session.client,
        model: session.actualModel || session.model,
        routeId: session.routeId,
        session: this._projectSession(session),
      });
    }
    return this._projectSession(session);
  }

  recordAttemptFailure(sessionId, { routeId = '', status = 0, latencyMs = 0, reason = '', willRetry = false } = {}) {
    const session = this._sessions.get(sessionId);
    if (!session) return null;
    const nowMs = this.now();
    const attempt = {
      routeId: scrubText(routeId).slice(0, 64),
      status: Number(status) || 0,
      latencyMs: Math.max(0, Math.round(Number(latencyMs) || 0)),
      error: scrubText(reason).slice(0, 160),
      retried: Boolean(willRetry),
    };
    if (session.attempts.length < 16) {
      session.attempts.push(attempt);
    }
    session.updatedAtMs = nowMs;
    session.updatedAtIso = new Date(nowMs).toISOString();
    if (willRetry) {
      this._totals.totalFailovers += 1;
      session.phase = PHASES.RETRY;
      this._pushEvent('session:failover', {
        sessionId,
        phase: PHASES.RETRY,
        client: session.client,
        model: session.actualModel || session.model,
        routeId: attempt.routeId,
        status: attempt.status,
        reason: attempt.error,
        session: this._projectSession(session),
      });
    }
    return this._projectSession(session);
  }

  _applyTapMetrics(session, metrics) {
    if (!metrics) return;
    const nowMs = this.now();
    if (metrics.actualModel) session.actualModel = scrubText(metrics.actualModel).slice(0, 96);
    if (metrics.ttftMs !== null && metrics.ttftMs !== undefined) {
      session.ttftMs = Math.max(0, Math.round(Number(metrics.ttftMs)));
    }
    if (Number.isFinite(Number(metrics.tps)) && Number(metrics.tps) >= 0) {
      session.tps = round1(Number(metrics.tps));
      if (session.tps > this._totals.peakTps) {
        this._totals.peakTps = session.tps;
      }
    }
    if (Number.isFinite(Number(metrics.bytes))) {
      session.bytes = Math.max(session.bytes, Number(metrics.bytes));
    }
    session.latencyMs = Math.max(0, Math.round(nowMs - session.startedAtMs));
    if (metrics.usage) {
      session.usage = { ...session.usage, ...metrics.usage };
    }
    if (metrics.contextXray) {
      session.contextXray = { ...session.contextXray, ...metrics.contextXray };
    }
    if (Array.isArray(metrics.activeSkills) && metrics.activeSkills.length > 0) {
      session.activeSkills = metrics.activeSkills.slice(0, 8).map((sk) => ({
        ...sk,
        latencyMs: session.latencyMs,
      }));
    }
    if (Array.isArray(metrics.tools)) {
      session.activeTools = metrics.tools.slice(0, 16);
    }
    if (Array.isArray(metrics.mcpTools)) {
      session.mcpTools = metrics.mcpTools.slice(0, 12).map((m) => ({ ...m }));
    }
    if (Array.isArray(metrics.fileOps)) {
      session.fileOps = metrics.fileOps.slice(-16).map((op) => ({ ...op }));
    }
    if (metrics.phase && !session.done) {
      session.phase = metrics.phase;
    }
    if (!session.done) {
      if (session.phase === PHASES.THINKING) session.progressPct = Math.max(session.progressPct, 30);
      else if (session.phase === PHASES.TOOL_EXEC) session.progressPct = Math.max(session.progressPct, 58);
      else if (session.phase === PHASES.STREAMING) session.progressPct = Math.min(94, Math.max(session.progressPct, 74));
    }
    session.updatedAtMs = nowMs;
    session.updatedAtIso = new Date(nowMs).toISOString();
  }

  updateFromTap(sessionId, tapEventType, payload = {}) {
    const session = this._sessions.get(sessionId);
    if (!session || session.done) return null;
    const prevPhase = session.phase;
    const prevFirstToken = session.ttftMs === null;
    this._applyTapMetrics(session, payload.metrics);

    const nowMs = this.now();
    if (tapEventType === 'tool') {
      this._pushEvent('session:tool', {
        sessionId,
        phase: session.phase,
        client: session.client,
        model: session.actualModel || session.model,
        routeId: session.routeId,
        tool: payload.tool,
        server: payload.server,
        session: this._projectSession(session),
      });
    } else if (tapEventType === 'file_op') {
      this._pushEvent('session:file_op', {
        sessionId,
        phase: session.phase,
        client: session.client,
        model: session.actualModel || session.model,
        routeId: session.routeId,
        fileOp: payload.fileOp,
        tool: payload.tool,
        server: payload.server,
        session: this._projectSession(session),
      });
    } else if (tapEventType === 'chunk' || tapEventType === 'phase' || tapEventType === 'usage') {
      const phaseChanged = session.phase !== prevPhase;
      const firstTokenArrived = prevFirstToken && session.ttftMs !== null;
      const due = nowMs - session.lastChunkEventAtMs >= this.chunkEventMinIntervalMs;
      if (phaseChanged || firstTokenArrived || due || tapEventType === 'usage') {
        session.lastChunkEventAtMs = nowMs;
        this._pushEvent(phaseChanged ? 'session:phase' : 'session:chunk', {
          sessionId,
          phase: session.phase,
          client: session.client,
          model: session.actualModel || session.model,
          routeId: session.routeId,
          tps: session.tps,
          ttftMs: session.ttftMs,
          bytes: session.bytes,
          session: this._projectSession(session),
        });
      }
    }
    return this._projectSession(session);
  }

  completeSession(sessionId, { statusCode = 200, metrics = null, latencyMs = null, routeId = '' } = {}) {
    const session = this._sessions.get(sessionId);
    if (!session || session.done) return null;
    const nowMs = this.now();
    if (routeId) session.routeId = scrubText(routeId).slice(0, 64);
    this._applyTapMetrics(session, metrics);

    session.done = true;
    session.phase = PHASES.DONE;
    session.statusCode = Number(statusCode) || 200;
    session.progressPct = 100;
    session.latencyMs = latencyMs !== null && Number.isFinite(Number(latencyMs))
      ? Math.max(0, Math.round(Number(latencyMs)))
      : Math.max(0, Math.round(nowMs - session.startedAtMs));
    session.completedAtMs = nowMs;
    session.completedAtIso = new Date(nowMs).toISOString();
    session.updatedAtMs = nowMs;
    session.updatedAtIso = session.completedAtIso;

    session.activeSkills = session.activeSkills.map((sk) => ({
      ...sk,
      status: 'DONE',
      latencyMs: session.latencyMs,
    }));
    session.mcpTools = session.mcpTools.map((m) => ({
      ...m,
      status: m.status === 'ACTIVE' ? 'DONE' : m.status,
    }));
    if (session.attempts.length < 16) {
      session.attempts.push({
        routeId: session.routeId,
        status: session.statusCode,
        latencyMs: session.latencyMs,
        error: '',
        retried: false,
      });
    }

    this._totals.completedSessions += 1;
    this._totals.totalInputTokens += session.usage.inputTokens || 0;
    this._totals.totalCachedTokens += session.usage.cachedTokens || 0;
    this._totals.totalReasoningTokens += session.usage.reasoningTokens || 0;
    this._totals.totalOutputTokens += session.usage.outputTokens || 0;
    if (session.ttftMs !== null) {
      this._totals.ttftSumMs += session.ttftMs;
      this._totals.ttftCount += 1;
    }
    this._totals.latencySumMs += session.latencyMs;
    this._totals.latencyCount += 1;
    if (session.tps > this._totals.peakTps) {
      this._totals.peakTps = session.tps;
    }

    const projected = this._projectSession(session);
    this._pushEvent('session:done', {
      sessionId,
      phase: PHASES.DONE,
      client: session.client,
      model: session.actualModel || session.model,
      routeId: session.routeId,
      statusCode: session.statusCode,
      tps: session.tps,
      ttftMs: session.ttftMs,
      latencyMs: session.latencyMs,
      usage: projected.usage,
      session: projected,
    });
    return projected;
  }

  failSession(sessionId, { statusCode = 502, error = 'upstream-error', latencyMs = null, metrics = null } = {}) {
    const session = this._sessions.get(sessionId);
    if (!session || session.done) return null;
    const nowMs = this.now();
    this._applyTapMetrics(session, metrics);

    session.done = true;
    session.phase = PHASES.ERROR;
    session.statusCode = Number(statusCode) || 502;
    session.error = scrubText(error).slice(0, 240);
    session.progressPct = 100;
    session.latencyMs = latencyMs !== null && Number.isFinite(Number(latencyMs))
      ? Math.max(0, Math.round(Number(latencyMs)))
      : Math.max(0, Math.round(nowMs - session.startedAtMs));
    session.completedAtMs = nowMs;
    session.completedAtIso = new Date(nowMs).toISOString();
    session.updatedAtMs = nowMs;
    session.updatedAtIso = session.completedAtIso;

    session.activeSkills = session.activeSkills.map((sk) => ({
      ...sk,
      status: 'LOCKED',
      latencyMs: session.latencyMs,
    }));

    this._totals.failedSessions += 1;
    this._totals.latencySumMs += session.latencyMs;
    this._totals.latencyCount += 1;

    const projected = this._projectSession(session);
    this._pushEvent('session:error', {
      sessionId,
      phase: PHASES.ERROR,
      client: session.client,
      model: session.actualModel || session.model,
      routeId: session.routeId,
      statusCode: session.statusCode,
      error: session.error,
      latencyMs: session.latencyMs,
      session: projected,
    });
    return projected;
  }

  emitKernelEvent(type, data = {}) {
    return this._pushEvent(type, data);
  }

  getActiveCount() {
    let active = 0;
    for (const session of this._sessions.values()) {
      if (!session.done) active += 1;
    }
    return active;
  }

  _buildOmni(sessions, circuitSnapshot) {
    const active = sessions.filter((s) => !s.done);
    const focus = active.at(-1) || sessions.at(-1) || null;
    const pool = active.length > 0 ? active : focus ? [focus] : [];

    // Aggregate active skills
    const skillMap = new Map();
    for (const sess of pool) {
      for (const sk of sess.activeSkills || []) {
        const prev = skillMap.get(sk.id);
        if (prev) {
          prev.hits += sk.hits || 1;
          prev.latencyMs = Math.max(prev.latencyMs || 0, sk.latencyMs || 0);
          if (sk.status === 'RUNNING') prev.status = 'RUNNING';
        } else {
          skillMap.set(sk.id, { ...sk });
        }
      }
    }

    // Aggregate MCP bridges (always include 4 canonical bridge slots for live-visualizer)
    const mcpMap = new Map();
    for (const server of DEFAULT_MCP_SERVERS) {
      mcpMap.set(server, {
        server,
        tool: 'standby',
        target: 'ready',
        calls: 0,
        latencyMs: 0,
        status: 'STANDBY',
      });
    }
    for (const sess of pool) {
      for (const m of sess.mcpTools || []) {
        const prev = mcpMap.get(m.server);
        mcpMap.set(m.server, {
          server: m.server,
          tool: m.tool,
          target: m.target || sess.actualModel || 'local',
          calls: (prev?.calls || 0) + (m.calls || 1),
          latencyMs: Math.max(prev?.latencyMs || 0, m.latencyMs || 0),
          status: m.status === 'ACTIVE' || prev?.status === 'ACTIVE' ? 'ACTIVE' : m.status || 'DONE',
        });
      }
    }

    // Aggregate recent file operations (newest first, max 16)
    const fileOps = [];
    for (let i = sessions.length - 1; i >= 0 && fileOps.length < 16; i -= 1) {
      const sess = sessions[i];
      for (let j = (sess.fileOps?.length || 0) - 1; j >= 0 && fileOps.length < 16; j -= 1) {
        fileOps.push({
          ...sess.fileOps[j],
          sessionId: sess.sessionId,
        });
      }
    }

    // Context X-Ray from focus session (or zeros)
    const contextXray = focus
      ? { ...focus.contextXray }
      : {
          systemTok: 0,
          skillTok: 0,
          workspaceTok: 0,
          inputTok: 0,
          cachedTok: 0,
          reasoningTok: 0,
          outputTok: 0,
          cacheHitPct: null,
          savedPct: 0,
        };

    const healthyRoutes = circuitSnapshot?.summary
      ? circuitSnapshot.summary.closed + circuitSnapshot.summary.halfOpen
      : 0;
    const shield = {
      client: focus?.client || 'Codex CLI',
      route: focus?.routeName || focus?.routeId || 'ColdCoffee Native Kernel',
      model: focus?.actualModel || focus?.model || 'waiting',
      reasoningEffort: focus?.reasoningEffort || 'READY',
      refusals: 0,
      blocks: focus && focus.statusCode === 403 ? 1 : 0,
      failoverReady: healthyRoutes > 1 || (circuitSnapshot?.summary?.total || 0) > 1,
      savedPct: contextXray.savedPct,
    };

    const podSource = active.length > 0 ? active : sessions.slice(-6);
    const agentPods = podSource.slice(-8).reverse().map((s) => ({
      id: s.sessionId,
      name: `${s.client.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${s.seq}`,
      role: s.client,
      client: s.client,
      model: s.actualModel || s.model || 'waiting',
      routeId: s.routeId,
      tool: s.activeTools[0] || s.mcpTools[0]?.tool || 'stream_tap',
      currentTool: s.activeTools[0] || s.mcpTools[0]?.tool || 'stream_tap',
      skill: s.activeSkills[0]?.id || 'live-workbench-telemetry',
      activeSkill: s.activeSkills[0]?.id || 'live-workbench-telemetry',
      phase: s.phase === PHASES.DONE ? 'VERIFIED' : s.phase,
      status: s.phase === PHASES.DONE ? 'VERIFIED' : s.phase,
      progress: s.progressPct,
      progressPct: s.progressPct,
      tps: s.tps,
      ms: s.latencyMs,
    }));

    return {
      activeSkills: [...skillMap.values()],
      mcpTools: [...mcpMap.values()],
      fileOps,
      contextXray,
      shield,
      agentPods,
    };
  }

  snapshot({ kernelMeta = {}, circuitSnapshot = null } = {}) {
    const sessions = this._sessionOrder
      .map((id) => this._sessions.get(id))
      .filter(Boolean)
      .map((s) => this._projectSession(s));

    const activeSessions = sessions.filter((s) => !s.done);
    const currentTps = activeSessions.length > 0
      ? round1(activeSessions.reduce((acc, s) => acc + (s.tps || 0), 0))
      : (sessions.at(-1)?.tps || 0);

    const avgTtftMs = this._totals.ttftCount > 0
      ? round1(this._totals.ttftSumMs / this._totals.ttftCount)
      : null;
    const avgLatencyMs = this._totals.latencyCount > 0
      ? round1(this._totals.latencySumMs / this._totals.latencyCount)
      : null;
    const cacheHitPct = this._totals.totalInputTokens > 0
      ? Math.min(100, round1((this._totals.totalCachedTokens / this._totals.totalInputTokens) * 100))
      : null;

    const omni = this._buildOmni(sessions, circuitSnapshot);

    return scrubValue({
      kernel: {
        name: kernelMeta.name || 'ColdCoffee Native Kernel',
        version: kernelMeta.version || '5.0.0',
        running: Boolean(kernelMeta.running),
        host: kernelMeta.host || '127.0.0.1',
        port: kernelMeta.port || 0,
        uptimeMs: kernelMeta.uptimeMs || 0,
        startedAt: kernelMeta.startedAt || null,
      },
      metrics: {
        totalRequests: this._totals.totalRequests,
        activeSessions: activeSessions.length,
        completedSessions: this._totals.completedSessions,
        failedSessions: this._totals.failedSessions,
        totalFailovers: this._totals.totalFailovers,
        totalInputTokens: this._totals.totalInputTokens,
        totalCachedTokens: this._totals.totalCachedTokens,
        totalReasoningTokens: this._totals.totalReasoningTokens,
        totalOutputTokens: this._totals.totalOutputTokens,
        avgTtftMs,
        avgLatencyMs,
        currentTps,
        peakTps: this._totals.peakTps,
        cacheHitPct,
      },
      circuits: circuitSnapshot || {
        summary: { total: 0, closed: 0, halfOpen: 0, open: 0 },
        routes: [],
      },
      sessions,
      activePods: omni.agentPods,
      omni,
      events: this._events.slice(-this.maxEvents),
      ts: new Date(this.now()).toISOString(),
    });
  }
}

module.exports = {
  PHASES,
  DEFAULT_MCP_SERVERS,
  SessionScheduler,
};

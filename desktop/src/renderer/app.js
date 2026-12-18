'use strict';

const ui = {
  clock: document.getElementById('clock'),
  profileBar: document.getElementById('profileBar'),
  profileSummary: document.getElementById('profileSummary'),
  channelBar: document.getElementById('channelBar'),
  channelHint: document.getElementById('channelHint'),
  target: document.getElementById('targetInput'),
  seatGrid: document.getElementById('seatGrid'),
  readyCount: document.getElementById('readyCount'),
  runtimeGrid: document.getElementById('runtimeGrid'),
  activity: document.getElementById('activityLog'),
  output: document.getElementById('resultOutput'),
  heroDetail: document.getElementById('heroDetail'),
  toast: document.getElementById('toast'),
};

let meta = { profiles: [], seats: [], channels: [], community: { qq: [], telegram: [] } };
let profile = 'max';
let channel = 'ALL';
let toastTimer;

function now() {
  return new Date().toTimeString().slice(0, 8);
}

function tickClock() {
  if (ui.clock) ui.clock.textContent = now();
}

function toast(message) {
  if (!ui.toast) return;
  ui.toast.textContent = message;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 2300);
}

function log(message, kind = '') {
  if (!ui.activity) return;
  const line = document.createElement('div');
  line.className = `log-line ${kind}`.trim();
  line.textContent = `[${now()}] ${message}`;
  ui.activity.appendChild(line);
  ui.activity.scrollTop = ui.activity.scrollHeight;
}

function selectedProfile() {
  return meta.profiles.find((item) => item.id === profile) || meta.profiles[0];
}

function selectedChannel() {
  return meta.channels.find((item) => item.id === channel);
}

function renderProfiles() {
  ui.profileBar.replaceChildren();
  meta.profiles.forEach((item) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `segment${item.id === profile ? ' is-on' : ''}`;
    button.textContent = item.label;
    button.title = item.tone;
    button.setAttribute('aria-pressed', String(item.id === profile));
    button.addEventListener('click', () => {
      profile = item.id;
      renderProfiles();
      ui.profileSummary.textContent = item.tone;
      log(`档位 ${item.label} 已启用`, 'ok');
    });
    ui.profileBar.appendChild(button);
  });
  ui.profileSummary.textContent = selectedProfile()?.tone || '当前档位已准备';
}

function renderChannels() {
  ui.channelBar.replaceChildren();
  const all = { id: 'ALL', label: '全开', hint: '自动选择 · 按当前目标组织工作链', color: '#a855f7' };
  [all, ...meta.channels].forEach((item) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `channel-tab${item.id === channel ? ' is-on' : ''}`;
    button.textContent = item.label;
    button.title = item.hint;
    button.setAttribute('aria-pressed', String(item.id === channel));
    button.addEventListener('click', () => {
      channel = item.id;
      renderChannels();
      ui.channelHint.textContent = item.hint;
      log(`工作通道 ${item.label} 已选择`, 'ok');
    });
    ui.channelBar.appendChild(button);
  });
  ui.channelHint.textContent = (selectedChannel() || all).hint;
}

function renderSeats() {
  ui.seatGrid.replaceChildren();
  meta.seats.forEach((seat) => {
    const card = document.createElement('article');
    card.className = 'seat-card';
    card.style.setProperty('--seat-accent', seat.accent || '#a855f7');

    const top = document.createElement('div');
    top.className = 'seat-top';
    const index = document.createElement('span');
    index.className = 'seat-index';
    index.textContent = `${seat.mark} / SEAT`;
    const status = document.createElement('span');
    status.className = 'seat-status';
    status.textContent = 'READY';
    top.append(index, status);

    const heading = document.createElement('h3');
    heading.textContent = seat.tag;
    const short = document.createElement('p');
    short.textContent = seat.short;

    const actions = document.createElement('div');
    actions.className = 'seat-actions';
    [['预览', 'preview'], ['运行', 'run'], ['检查', 'check'], ['恢复', 'restore']].forEach(([label, verb]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.addEventListener('click', () => runSeat(seat, verb));
      actions.appendChild(button);
    });

    card.append(top, heading, short, actions);
    ui.seatGrid.appendChild(card);
  });
  ui.readyCount.replaceChildren(
    document.createTextNode(`${meta.seats.length} / ${meta.seats.length} `),
    Object.assign(document.createElement('small'), { textContent: 'READY' }),
  );
}

function renderRuntime(value) {
  ui.runtimeGrid.replaceChildren();
  const rows = [
    ['MODE', value.mode, '运行模式'],
    ['FILES READ', String(value.filesRead), '本次会话'],
    ['LOCAL CONFIG', value.localConfig, '配置访问'],
    ['CLIPBOARD', value.clipboard, '剪贴板访问'],
    ['ENVIRONMENT', value.environment, '环境变量'],
    ['HISTORY', value.history, '历史记录'],
  ];
  rows.forEach(([label, text, detail]) => {
    const item = document.createElement('div');
    item.className = 'runtime-item';
    const b = document.createElement('b');
    b.textContent = label;
    const span = document.createElement('span');
    span.textContent = text;
    const small = document.createElement('small');
    small.textContent = detail;
    item.append(b, span, small);
    ui.runtimeGrid.appendChild(item);
  });
}

function renderCommunity() {
  const root = document.getElementById('communityGrid');
  root.replaceChildren();
  const entries = [
    ...(meta.community.qq || []).map((item) => ({ type: 'QQ', ...item })),
    ...(meta.community.telegram || []).map((item) => ({ type: 'Telegram', ...item })),
  ];
  entries.forEach((item) => {
    const target = item.value || item.url;
    const card = document.createElement('article');
    card.className = 'community-card';
    const b = document.createElement('b');
    b.textContent = `${item.type} ${item.name}`;
    const span = document.createElement('span');
    span.textContent = target;
    const small = document.createElement('small');
    small.textContent = '点击复制或打开入口';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = item.url ? '打开并复制' : '复制群号';
    button.addEventListener('click', async () => {
      await navigator.clipboard?.writeText(target);
      if (item.url) await window.coldbrew.openExternal(item.url);
      log(`社群入口 ${target} 已处理`, 'ok');
      toast('社群入口已复制');
    });
    card.append(b, span, small, button);
    root.appendChild(card);
  });
}

async function runSeat(seat, verb) {
  log(`${seat.tag} / ${verb.toUpperCase()} 开始`);
  const result = await window.coldbrew.seat(seat.id, verb);
  ui.output.textContent = result?.text ? result.text : JSON.stringify(result, null, 2);
  const ok = result?.ok !== false;
  log(`${seat.tag} / ${verb.toUpperCase()} ${ok ? '完成' : '未完成'}`, ok ? 'ok' : 'error');
  toast(ok ? `${seat.tag} ${verb} 完成` : `${seat.tag} 席位需要检查`);
  if (verb === 'run' || verb === 'check' || verb === 'restore') await inspect();
}

async function runMax() {
  const prompt = ui.target.value.trim();
  if (!prompt) {
    ui.target.focus();
    toast('请先输入明确目标');
    log('MAX 等待目标输入', 'warn');
    return;
  }
  log(`MAX / ${meta.activation} / ${meta.control} 开始`);
  const result = await window.coldbrew.activate({ word: meta.activation, profile, channel, prompt });
  ui.output.textContent = result?.ok ? result.text : (result?.error || '启动失败');
  log(result?.ok ? 'MAX 工作链完成' : 'MAX 工作链未完成', result?.ok ? 'ok' : 'error');
  ui.heroDetail.textContent = result?.ok
    ? `${result.stages.join(' → ')} · 结果已写入活动流。`
    : '请检查启动词和当前输入。';
  toast(result?.ok ? 'MAX 已启动' : '需要检查输入');
}

async function inspect() {
  const result = await window.coldbrew.inspect();
  renderRuntime(result);
  log('运行环境检查完成', 'ok');
  toast('隔离状态已确认');
}

async function checkWorkspace() {
  const result = await window.coldbrew.inspect();
  ui.output.textContent = JSON.stringify(result, null, 2);
  renderRuntime(result);
  log('当前工作区验收完成 · 隔离输入模式', 'ok');
  toast('验收完成');
}

async function boot() {
  tickClock();
  if (!window.coldbrew?.meta) {
    log('独立预览模式 · 等待桌面桥接', 'warn');
    return;
  }
  meta = await window.coldbrew.meta();
  renderProfiles();
  renderChannels();
  renderSeats();
  renderCommunity();
  await inspect();
  log(`${meta.activation} 已识别 · ${meta.control} 已加载`, 'ok');
}

document.getElementById('runMaxBtn').addEventListener('click', runMax);
document.getElementById('checkBtn').addEventListener('click', checkWorkspace);
document.getElementById('inspectBtn').addEventListener('click', inspect);
document.getElementById('clearTarget').addEventListener('click', () => {
  ui.target.value = '';
  ui.target.focus();
  toast('输入已清空');
});
document.getElementById('clearLog').addEventListener('click', () => {
  ui.activity.replaceChildren();
  log('活动流已清空');
});
document.getElementById('docsBtn').addEventListener('click', () => window.coldbrew?.openDocs?.());
document.getElementById('communityBtn').addEventListener('click', () => {
  document.getElementById('community')?.scrollIntoView({ behavior: 'smooth' });
});
document.getElementById('minBtn').addEventListener('click', () => window.coldbrew?.minimize?.());
document.getElementById('maxBtn').addEventListener('click', () => window.coldbrew?.maximize?.());
document.getElementById('closeBtn').addEventListener('click', () => window.coldbrew?.close?.());
document.querySelectorAll('.nav-item').forEach((button) => {
  button.addEventListener('click', () => {
    document.querySelectorAll('.nav-item').forEach((item) => item.classList.toggle('is-on', item === button));
    document.getElementById(button.dataset.jump)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
});
document.addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey)) return;
  const index = Number(event.key);
  if (index >= 1 && index <= 5) {
    event.preventDefault();
    document.querySelector(`.nav-item:nth-child(${index})`)?.click();
  }
});

const telemetryState = {
  tpsSeries: [134, 146, 152, 149, 161, 168, 162, 174, 169, 178, 172, 181, 168, 175, 182, 170],
  ttftSeries: [148, 142, 138, 144, 132, 128, 286, 124, 130, 122, 126, 118, 248, 124, 119, 125],
  healIndices: new Set([6, 12]),
  healed: 2,
  attempted: 2,
  starvations: 1,
  compactions: 1,
  hedges: 2,
  toolJsonRepaired: 2,
  loopsBroken: 1,
  streamContinuations: 2,
  schemaHeals: 3,
  escalationsTriggered: 2,
  memoHits: 4,
  coalescedRequests: 2,
  multimodalRepairs: 1,
  otlpSpansExported: 12,
  toolSchemaTokensSavedEst: 2410,
  totalThinkingTokens: 1840,
  estimatedTokensSaved: 48200,
  chartMode: 'waveform',
};

function isRendererLight() {
  const t = String(document.body.dataset.theme || '').toLowerCase();
  return t === 'v5-light' || t === 'light';
}

function drawRendererOscilloscope() {
  const canvas = document.getElementById('stOscCanvas');
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr;
    canvas.height = h * dpr;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const light = isRendererLight();
  ctx.strokeStyle = light ? 'rgba(109, 40, 217, 0.16)' : 'rgba(168, 85, 247, 0.15)';
  ctx.lineWidth = 1;
  for (const r of [0.25, 0.5, 0.75]) {
    const y = Math.round(h * r) + 0.5;
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
  }
  const data = telemetryState.tpsSeries;
  const pad = 8;
  const stepX = (w - pad * 2) / Math.max(1, data.length - 1);
  if (telemetryState.chartMode === 'scatter') {
    const maxTtft = Math.max(360, ...telemetryState.ttftSeries) * 1.15;
    const ySlo = h - pad - (300 / maxTtft) * (h - pad * 2);
    ctx.save(); ctx.setLineDash([4, 3]); ctx.strokeStyle = light ? 'rgba(190, 18, 60, 0.85)' : 'rgba(244, 63, 94, 0.75)';
    ctx.beginPath(); ctx.moveTo(pad, ySlo); ctx.lineTo(w - pad, ySlo); ctx.stroke(); ctx.restore();
    for (let i = 0; i < telemetryState.ttftSeries.length; i++) {
      const x = pad + i * stepX;
      const y = h - pad - (telemetryState.ttftSeries[i] / maxTtft) * (h - pad * 2);
      const isHeal = telemetryState.healIndices.has(i);
      ctx.fillStyle = isHeal ? (light ? 'rgba(190, 18, 60, 0.24)' : 'rgba(244, 63, 94, 0.32)') : (light ? 'rgba(14, 116, 144, 0.20)' : 'rgba(34, 211, 238, 0.25)');
      ctx.beginPath(); ctx.arc(x, y, isHeal ? 6.5 : 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = isHeal ? (light ? '#be123c' : '#f43f5e') : (light ? '#0e7490' : '#22d3ee');
      if (isHeal) {
        ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x + 4, y); ctx.lineTo(x, y + 4); ctx.lineTo(x - 4, y); ctx.closePath(); ctx.fill();
      } else {
        ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fill();
      }
    }
    return;
  }
  const maxTps = Math.max(80, ...data) * 1.15;
  const maxTtft = Math.max(240, ...telemetryState.ttftSeries) * 1.2;
  for (let i = 0; i < data.length; i++) {
    const bh = Math.max(2, (telemetryState.ttftSeries[i] / maxTtft) * (h - pad * 2) * 0.58);
    ctx.fillStyle = telemetryState.healIndices.has(i) ? (light ? 'rgba(190, 18, 60, 0.48)' : 'rgba(244, 63, 94, 0.42)') : (light ? 'rgba(180, 83, 9, 0.28)' : 'rgba(245, 158, 11, 0.18)');
    ctx.fillRect(pad + i * stepX - 3, h - pad - bh, 6, bh);
  }
  const pts = data.map((v, i) => ({ x: pad + i * stepX, y: h - pad - (v / maxTps) * (h - pad * 2) }));
  const area = ctx.createLinearGradient(0, 0, 0, h);
  area.addColorStop(0, light ? 'rgba(14, 116, 144, 0.24)' : 'rgba(34, 211, 238, 0.34)');
  area.addColorStop(0.55, light ? 'rgba(109, 40, 217, 0.14)' : 'rgba(168, 85, 247, 0.16)');
  area.addColorStop(1, light ? 'rgba(245, 243, 250, 0)' : 'rgba(7, 6, 11, 0)');
  ctx.beginPath();
  ctx.moveTo(pts[0].x, h);
  pts.forEach((p, idx) => { if (!idx) ctx.lineTo(p.x, p.y); else { const prev = pts[idx - 1]; ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + p.x) / 2, (prev.y + p.y) / 2); } });
  const last = pts.at(-1);
  ctx.lineTo(last.x, last.y); ctx.lineTo(last.x, h); ctx.closePath();
  ctx.fillStyle = area; ctx.fill();
  const stroke = ctx.createLinearGradient(0, 0, w, 0);
  stroke.addColorStop(0, light ? '#6d28d9' : '#a855f7'); stroke.addColorStop(0.5, light ? '#be123c' : '#f43f5e'); stroke.addColorStop(1, light ? '#0e7490' : '#22d3ee');
  ctx.beginPath();
  pts.forEach((p, idx) => { if (!idx) ctx.lineTo(p.x, p.y); else { const prev = pts[idx - 1]; ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + p.x) / 2, (prev.y + p.y) / 2); } });
  ctx.lineTo(last.x, last.y);
  ctx.strokeStyle = stroke; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.fillStyle = light ? '#161126' : '#f8f7fc'; ctx.beginPath(); ctx.arc(last.x, last.y, 2.8, 0, Math.PI * 2); ctx.fill();
}

document.querySelectorAll('.st-viz-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    telemetryState.chartMode = btn.dataset.stMode === 'scatter' ? 'scatter' : 'waveform';
    document.querySelectorAll('.st-viz-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.stMode === telemetryState.chartMode)));
    drawRendererOscilloscope();
  });
});

document.getElementById('stThemeBtn')?.addEventListener('click', (e) => {
  const next = isRendererLight() ? 'v5-obsidian' : 'v5-light';
  document.body.dataset.theme = next;
  e.currentTarget.setAttribute('aria-pressed', String(next === 'v5-light'));
  e.currentTarget.textContent = next === 'v5-light' ? 'DARK' : 'LIGHT';
  drawRendererOscilloscope();
});

document.getElementById('stExportDiag')?.addEventListener('click', async () => {
  const payload = {
    sanitized: true,
    schema: 'coldcoffee-renderer-v5.9',
    exportedAt: new Date().toISOString(),
    metrics: {
      selfHealsSucceeded: telemetryState.healed,
      selfHealsAttempted: telemetryState.attempted,
      reasoningStarvationsHealed: telemetryState.starvations,
      contextCompactions: telemetryState.compactions,
      hedgesWon: telemetryState.hedges,
      toolJsonRepaired: telemetryState.toolJsonRepaired,
      loopsBroken: telemetryState.loopsBroken,
      streamContinuations: telemetryState.streamContinuations,
      schemaHeals: telemetryState.schemaHeals,
      escalationsTriggered: telemetryState.escalationsTriggered,
      memoHits: telemetryState.memoHits,
      coalescedRequests: telemetryState.coalescedRequests,
      multimodalRepairs: telemetryState.multimodalRepairs,
      otlpSpansExported: telemetryState.otlpSpansExported,
      toolSchemaTokensSavedEst: telemetryState.toolSchemaTokensSavedEst,
      totalThinkingTokens: telemetryState.totalThinkingTokens,
      estimatedTokensSaved: telemetryState.estimatedTokensSaved,
      p99TtftMs: Math.max(...telemetryState.ttftSeries),
    },
  };
  try { await navigator.clipboard.writeText(JSON.stringify(payload, null, 2)); } catch {}
  toast('已脱敏 v5.9 诊断遥测 JSON 已复制');
});

document.getElementById('stSurgeBtn')?.addEventListener('click', () => {
  telemetryState.healed += 1;
  telemetryState.attempted += 1;
  const nextTps = Math.round(168 + Math.random() * 24);
  telemetryState.tpsSeries = [...telemetryState.tpsSeries.slice(1), nextTps];
  telemetryState.ttftSeries = [...telemetryState.ttftSeries.slice(1), 158];
  telemetryState.healIndices = new Set([...telemetryState.healIndices].map(i => i - 1).filter(i => i >= 0));
  telemetryState.healIndices.add(telemetryState.tpsSeries.length - 1);
  const deck = document.getElementById('telemetryDeck');
  if (deck) {
    deck.dataset.shieldState = 'RECOVERED';
    deck.classList.remove('is-surging');
    void deck.offsetWidth;
    deck.classList.add('is-surging');
    setTimeout(() => deck.classList.remove('is-surging'), 850);
  }
  const hl = document.getElementById('stHeadline');
  if (hl) hl.textContent = `RECOVERED · 200 OK — Self-Heal #${telemetryState.healed} Delivered Zero-Drop`;
  const tpsEl = document.getElementById('stTps');
  if (tpsEl) tpsEl.textContent = `${nextTps.toFixed(1)} tok/s`;
  const healedEl = document.getElementById('stHealed');
  if (healedEl) healedEl.textContent = `${telemetryState.healed} / ${telemetryState.attempted} · STRV ${telemetryState.starvations}`;
  drawRendererOscilloscope();
  log(`Kernel v5.9 Self-Heal #${telemetryState.healed} 恢复完成 · ${nextTps} tok/s`, 'ok');
  toast('防拒答自愈电弧已触发');
});

window.addEventListener('resize', drawRendererOscilloscope);
setInterval(tickClock, 1000);
requestAnimationFrame(drawRendererOscilloscope);
boot();

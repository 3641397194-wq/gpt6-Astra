'use strict';
(() => {
  const api = window.coldbrew;
  if (!api?.workbenchMcp) return;
  const byId = id => document.getElementById(id);
  const open = byId('mcp-open'), panel = byId('mcp-panel'), toggle = byId('mcp-toggle');
  const copy = byId('mcp-copy'), feedback = byId('mcp-feedback'), command = byId('mcp-command');
  let state = { enabled: false, starting: false }, busy = false, refreshTimer;
  byId('mcp-shell').textContent = api.platform === 'win32' ? ' PowerShell ' : '终端';
  open.hidden = false;

  function inform(message = '', isError = false) {
    feedback.hidden = !message;
    feedback.textContent = message;
    feedback.dataset.error = String(isError);
  }

  function paint() {
    const enabled = state.enabled === true;
    const starting = state.starting === true;
    open.dataset.enabled = panel.dataset.enabled = String(enabled);
    byId('mcp-launch-status').textContent = enabled ? '已启用' : starting ? '正在开启' : '未启用';
    byId('mcp-state').textContent = enabled ? '本机 MCP 已启用' : starting ? '本机 MCP 正在开启' : '本机 MCP 未启用';
    byId('mcp-state-note').textContent = enabled ? '接入 Codex 后可调用，使用时请保持工作台打开。' : '开启后，AI 客户端才能调用工作台。';
    toggle.textContent = enabled ? '关闭本机 MCP' : '开启本机 MCP';
    toggle.disabled = busy || starting;
    copy.disabled = busy || !enabled;
  }

  async function readState() {
    clearTimeout(refreshTimer);
    try {
      state = await api.workbenchMcp('status');
      paint();
      if (state.starting) refreshTimer = setTimeout(readState, 180);
    } catch { inform('暂时读不到 MCP 状态，重新打开面板再试。', true); }
  }

  open.onclick = () => {
    if (!panel.open) panel.showModal();
    open.setAttribute('aria-expanded', 'true');
    inform();
    readState();
  };
  panel.addEventListener('close', () => open.setAttribute('aria-expanded', 'false'));
  byId('mcp-close').onclick = () => panel.close();
  toggle.onclick = async () => {
    if (busy || state.starting) return;
    const enable = !state.enabled;
    busy = true;
    command.hidden = true;
    inform();
    paint();
    try {
      state = await api.workbenchMcp(enable ? 'enable' : 'disable');
      inform(state.enabled ? '已开启。复制接入命令，把冷咖啡添加到 Codex。' : '已关闭，AI 客户端暂时无法调用工作台。');
    } catch {
      await readState();
      inform(enable ? '本机 MCP 未开启，请重试。' : '关闭操作未完成，请重试。', true);
    } finally { busy = false; paint(); }
  };
  copy.onclick = async () => {
    if (busy || !state.enabled) return;
    busy = true;
    command.hidden = true;
    paint();
    try {
      const result = await api.workbenchMcp('command');
      try {
        await navigator.clipboard.writeText(result.command);
        inform('命令已复制。请到' + (result.shell === 'PowerShell' ? ' PowerShell ' : '终端') + '粘贴运行。');
      } catch {
        command.value = result.command;
        command.hidden = false;
        command.focus();
        command.select();
        inform('请手动复制下方命令。');
      }
    } catch { inform('生成接入命令失败，请确认本机 MCP 已开启并重试。', true); }
    finally { busy = false; paint(); }
  };
  readState();
})();

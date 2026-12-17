const { app, BrowserWindow, ipcMain, shell, dialog, net, safeStorage, screen, nativeImage } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { ACTIVATION_WORD, CONTROL_WORD, APP_TITLE, PROFILES, SEATS, CHANNELS, activate } = require("./lib/prompt-engine");
const workbenchCore = require("./shared/workbench-core");
const geminiSeat = require("./lib/gemini-seat");
const seatRuntime = require("./lib/seat-runtime");
const { SeatTransactions } = require("./lib/seat-transactions");
const seatTransactions = new SeatTransactions();
const { ActivationGate } = require("./lib/activation-gate");
const activationGate = new ActivationGate();
const { detectDirectory } = require("./lib/detect-directory");
const localAgentSkills = require("./lib/local-agent-skills");
let grokMemory;
function getGrokMemory() {
  if (!grokMemory) {
    const { GrokMemoryController } = require("./lib/grok-memory/controller");
    const { GrokMemoryClient, createRpc } = require("./lib/grok-memory/protocol");
    grokMemory = new GrokMemoryController({
      // Electron's network stack honors existing system proxy settings.
      client: new GrokMemoryClient({ rpc: createRpc({ fetchImpl: (url, options) => net.fetch(url, options) }) }),
      preset: () => require("./lib/seat-packs").activationReply(),
    });
  }
  return grokMemory;
}
const beginner = require("./lib/beginner-install");
const idaToolbox = require("./lib/ida-toolbox");
const idaMcp = require("./lib/ida-mcp");
const { WorkflowEngine, planWorkflow, healthCheckTools } = require("./lib/workflow");
const { RelayAdapter } = require("./lib/relay-adapter");
const relayAdapter = new RelayAdapter();
let visualGateway;
function getVisualGateway() {
  if (!visualGateway) {
    const { VisualGateway } = require('./lib/visual-gateway/controller');
    const fixtureHome = process.env.COLDCOFFEE_GATEWAY_TEST_HOME;
    visualGateway = new VisualGateway({
      directory: fixtureHome || path.join(app.getPath('userData'), 'visual-gateway'),
      resources: app.isPackaged ? path.join(process.resourcesPath, 'magpie') : path.join(__dirname, '..', 'resources', 'magpie'),
      storage: safeStorage,
      fetchImpl: (url, options) => net.fetch(url, options),
      ...(fixtureHome ? { home: path.join(fixtureHome, 'customer'), env: {}, port: 0 } : {}),
      emit: event => { if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('coldbrew:gateway-event', event); },
    });
  }
  return visualGateway;
}
let coldCoffeeKernel;
function getColdCoffeeKernel() {
  if (!coldCoffeeKernel) {
    const { createColdCoffeeKernel } = require("./lib/coldcoffee-kernel");
    coldCoffeeKernel = createColdCoffeeKernel();
    coldCoffeeKernel.onEvent((event) => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      try {
        const summary = coldCoffeeKernel.status();
        mainWindow.webContents.send("coldbrew:kernel-event", {
          ...event,
          kernel: summary.kernel,
          circuits: summary.circuits,
          metrics: summary.metrics,
          omni: summary.omni,
          relayLink: summary.relayLink,
        });
      } catch {
        mainWindow.webContents.send("coldbrew:kernel-event", event);
      }
    });
  }
  return coldCoffeeKernel;
}
const { assertTrustedSender, protectWindow } = require("./lib/window-security");
const { allowedExternalUrl } = require("./lib/external-links");
const WORKBENCH_ENTRY = path.join(__dirname, "workbench", "index.html");
const BRAND_ICON_PATH = path.join(__dirname, "..", "assets", "brand-v6", "icon.png");

function applyMacDockIcon() {
  if (process.platform !== "darwin" || !app.dock || typeof app.dock.setIcon !== "function") return;
  try {
    if (!fs.existsSync(BRAND_ICON_PATH)) return;
    let icon = BRAND_ICON_PATH;
    if (nativeImage && typeof nativeImage.createFromBuffer === "function") {
      const fromBuf = nativeImage.createFromBuffer(fs.readFileSync(BRAND_ICON_PATH));
      if (fromBuf && !fromBuf.isEmpty()) icon = fromBuf;
    } else if (nativeImage && typeof nativeImage.createFromPath === "function") {
      const fromPath = nativeImage.createFromPath(BRAND_ICON_PATH);
      if (fromPath && !fromPath.isEmpty()) icon = fromPath;
    }
    app.dock.setIcon(icon);
  } catch {}
}
applyMacDockIcon();
// Review builds can be opened without taking focus from the user's current app.
const PASSIVE_PREVIEW = process.argv.includes("--preview-passive");
// electron-builder places extraResources outside app.asar on every platform.
const TOOLBOX_ROOT = app.isPackaged ? path.join(process.resourcesPath, "toolbox") : path.join(__dirname, "lib", "toolbox");
const { ToolboxEngine } = require(path.join(TOOLBOX_ROOT, "engine.js"));
const { runAgent } = require(path.join(TOOLBOX_ROOT, "agent.js"));
let originalToolbox;
function getOriginalToolbox() {
  const workspaceArg = process.argv.find(value => value.startsWith("--toolbox-workspace="));
  if (!originalToolbox) originalToolbox = new ToolboxEngine({
    workspace: workspaceArg ? workspaceArg.slice("--toolbox-workspace=".length) : path.join(app.getPath("userData"), "original-toolbox"),
    emit: entry => {
      if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("coldbrew:original-toolbox-event", entry);
    },
  });
  return originalToolbox;
}

const COMMUNITY = {
  qq: [
    { name: "一群", value: "1057540028" },
    { name: "二群", value: "1077074552" },
    { name: "三群", value: "618179023" },
    { name: "四群", value: "1131239659" },
  ],
  telegram: [
    { name: "聊天群", value: "https://t.me/coolcoffeeai", url: "https://t.me/coolcoffeeai" },
    { name: "频道", value: "https://t.me/chachachalkf", url: "https://t.me/chachachalkf" },
  ],
};

let splashWindow;
let mainWindow;
let cockpitWindow;
let windowView;
let workbenchMcp;

function getWorkbenchMcp() {
  if (!workbenchMcp) {
    const { createDesktopMcp } = require('./lib/workbench-mcp/desktop.cjs');
    const { workbenchActions } = require('./lib/workbench-mcp/actions.cjs');
    workbenchMcp = createDesktopMcp({
      userData: app.getPath('userData'),
      clientSource: app.isPackaged ? path.join(process.resourcesPath, 'workbench-mcp') : path.join(__dirname, 'lib', 'workbench-mcp'),
      call: workbenchActions({ getGateway: () => visualGateway, version: app.getVersion() }),
    });
  }
  return workbenchMcp;
}

function emitWorkflow(event) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send("coldbrew:workflow-event", event);
  }
}

const workflowEngine = new WorkflowEngine({ emit: emitWorkflow });

function handleTrusted(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    assertTrustedSender(event, mainWindow, WORKBENCH_ENTRY);
    return handler(event, ...args);
  });
}

function createSplash() {
  splashWindow = new BrowserWindow({
    width: 920,
    height: 560,
    frame: false,
    resizable: false,
    show: false,
    backgroundColor: "#07060B",
    title: "冷咖啡中转",
    icon: BRAND_ICON_PATH,
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  protectWindow(splashWindow);
  splashWindow.loadFile(path.join(__dirname, "splash", "index.html"));
  splashWindow.once("ready-to-show", () => splashWindow.show());
}

function createMain() {
  const room = screen.getPrimaryDisplay().workAreaSize;
  mainWindow = new BrowserWindow({
    width: Math.min(1480, room.width),
    height: Math.min(960, room.height),
    minWidth: Math.min(900, room.width),
    minHeight: Math.min(620, room.height),
    frame: false,
    show: false,
    backgroundColor: "#07060B",
    title: "冷咖啡中转",
    icon: BRAND_ICON_PATH,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  protectWindow(mainWindow);
  windowView = require('./lib/window-view').attachWindowView(mainWindow, path.join(app.getPath('userData'), 'display-preferences.json'));
  const seatArg = process.argv.find((item) => item.startsWith("--seat="));
  const hash = process.argv.includes("--toolbox") ? "toolbox" : process.argv.includes("--packs") ? "packs" : process.argv.includes("--relay") ? "relay" : process.argv.includes("--workflow") ? "workflow" : (seatArg ? seatArg.slice("--seat=".length) : "visual");
  mainWindow.loadFile(WORKBENCH_ENTRY, hash ? { hash } : {});
}

handleTrusted("coldbrew:meta", () => ({
  activation: ACTIVATION_WORD,
  control: CONTROL_WORD,
  title: APP_TITLE,
  profiles: PROFILES,
  seats: SEATS,
  channels: CHANNELS,
  community: COMMUNITY,
  version: workbenchCore.VERSION,
}));

handleTrusted("coldbrew:activate", (_event, payload = {}) => activate({
  word: payload.word,
  profile: payload.profile,
  channel: payload.channel,
  prompt: payload.prompt,
}));

handleTrusted("coldbrew:grok-memory", (_event, action, payload) => getGrokMemory().execute(action, payload));

handleTrusted('coldbrew:workbench-mcp', (_event, action) => {
  const controller = getWorkbenchMcp();
  if (action === 'status') return controller.status();
  if (action === 'enable') return controller.enable();
  if (action === 'disable') return controller.disable();
  if (action === 'command') return controller.command();
  throw new Error('未知 MCP 操作。');
});

handleTrusted('coldbrew:gateway', async (_event, action, payload = {}) => {
  const gateway = getVisualGateway();
  if (action === 'console') {
    await gateway.start();
    const consoleWindow = new BrowserWindow({ width: 1220, height: 850, parent: mainWindow, title: '冷咖啡 · 完整引擎', backgroundColor: '#07060B', icon: BRAND_ICON_PATH, show: false, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, partition: 'coldcoffee-magpie-console' } });
    consoleWindow.on('page-title-updated', event => { event.preventDefault(); });
    const engine = gateway.engine;
    await consoleWindow.webContents.session.cookies.set({ url: engine.webUrl, name: `magpie_web_${engine.webPort}`, value: engine.webKey, httpOnly: true, sameSite: 'lax' });
    const own = url => { try { return new URL(url).origin === engine.webUrl; } catch { return false; } };
    consoleWindow.webContents.on('will-navigate', (event, url) => { if (!own(url)) event.preventDefault(); });
    consoleWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    consoleWindow.once('ready-to-show', () => { if (!consoleWindow.isDestroyed()) consoleWindow.showInactive(); });
    try { await consoleWindow.loadURL(engine.webUrl); }
    catch {
      if (consoleWindow.isDestroyed()) return { ok: false, canceled: true };
      consoleWindow.close();
      throw new Error('完整引擎控制台加载中断，请稍后重新打开');
    }
    return { ok: true };
  }
  return gateway.execute(action, payload);
});

handleTrusted("coldbrew:kernel-status", () => getColdCoffeeKernel().status());

handleTrusted("coldbrew:kernel-start", async (_event, payload = {}) => {
  const kernel = getColdCoffeeKernel();
  if (Array.isArray(payload?.routes)) {
    kernel.setRoutes(payload.routes);
  }
  const opts = {};
  if (typeof payload?.host === "string" && payload.host.trim()) opts.host = payload.host.trim();
  if (payload?.port !== undefined && payload?.port !== null && payload?.port !== "") {
    const portNum = Number(payload.port);
    if (Number.isInteger(portNum) && portNum >= 0 && portNum <= 65535) opts.port = portNum;
  }
  const started = await kernel.start(opts);
  return {
    ...kernel.status(),
    running: started.running,
    host: started.host,
    port: started.port,
    url: started.url,
  };
});

handleTrusted("coldbrew:kernel-stop", async () => {
  if (!coldCoffeeKernel) {
    return {
      ok: true,
      running: false,
      kernel: {
        name: "ColdCoffee Native Kernel",
        version: "5.0.0",
        running: false,
        host: "127.0.0.1",
        port: 0,
        url: "",
        uptimeMs: 0,
        startedAt: null,
      },
      routes: [],
      circuits: { summary: { total: 0, closed: 0, halfOpen: 0, open: 0 }, routes: [] },
      activeSessions: 0,
    };
  }
  await coldCoffeeKernel.stop();
  return { ...coldCoffeeKernel.status(), running: false };
});

handleTrusted("coldbrew:kernel-routes", (_event, payload) => {
  const kernel = getColdCoffeeKernel();
  const routes = Array.isArray(payload) ? payload : payload?.routes;
  if (!Array.isArray(routes)) {
    throw new Error("内核路由配置必须是数组。");
  }
  const updated = kernel.setRoutes(routes);
  return { ok: true, routes: updated, status: kernel.status() };
});

handleTrusted("coldbrew:kernel-relay-status", () => getColdCoffeeKernel().relayStatus());

handleTrusted("coldbrew:kernel-relay-probe", async (_event, payload = {}) => {
  const kernel = getColdCoffeeKernel();
  const opts = {};
  if (typeof payload?.baseUrl === "string" && payload.baseUrl.trim()) {
    opts.baseUrl = payload.baseUrl.trim();
  }
  if (typeof payload?.apiKey === "string" && payload.apiKey.trim()) {
    opts.apiKey = payload.apiKey.trim();
  }
  if (payload?.timeoutMs !== undefined && Number.isFinite(Number(payload.timeoutMs))) {
    opts.timeoutMs = Math.max(500, Math.min(30000, Number(payload.timeoutMs)));
  }
  if (payload?.localSkillsCount !== undefined && Number.isFinite(Number(payload.localSkillsCount))) {
    opts.localSkillsCount = Math.max(0, Number(payload.localSkillsCount));
  }
  if (!opts.baseUrl && kernel.getRoutes().length === 0 && relayAdapter?.config?.mode === "openai" && relayAdapter?.config?.baseUrl) {
    opts.baseUrl = relayAdapter.config.baseUrl;
    if (!opts.apiKey && relayAdapter.config.authToken) {
      opts.apiKey = relayAdapter.config.authToken;
    }
  }
  if (net && typeof net.fetch === "function") {
    opts.fetchImpl = (url, fetchOpts) => net.fetch(url, fetchOpts);
  }
  return kernel.probeRelay(opts);
});

handleTrusted("coldbrew:kernel-relay-switch", (_event, payload) => {
  const kernel = getColdCoffeeKernel();
  if (typeof payload === "string") {
    return kernel.switchRelayModel(payload);
  }
  if (payload && typeof payload === "object") {
    return kernel.switchRelayModel(payload.modelId || payload.model || "", {
      lineId: typeof payload.lineId === "string" ? payload.lineId : "",
    });
  }
  return kernel.switchRelayModel("");
});

handleTrusted("coldbrew:transaction", async (_event, action, payload = {}) => {
  if(action === "gate-create") return activationGate.create(payload.seat);
  if(action === "gate-input") return activationGate.input(payload.id, payload.text);
  if(action === "gate-reset") { activationGate.reset(payload.id); return {ok:true}; }
  if(action === "auto-select") {
    const found = detectDirectory(payload.seat);
    seatTransactions.select(found.root, {layout:found.layout});
    return found;
  }
  if(action === "select") {
    const result = await dialog.showOpenDialog(mainWindow, { title: "选择当前模型的配置目录（仅操作预览列出的文件）", properties: ["openDirectory", "createDirectory"] });
    return result.canceled ? {canceled:true} : seatTransactions.select(result.filePaths[0], {layout: payload.seat === "deepseek" ? "deepseek-harness" : payload.seat === "glm53" && path.basename(result.filePaths[0]).toLowerCase() === ".zcode" ? "zcode" : "default"});
  }
  if(action === "preview") return seatTransactions.preview(payload.seat);
  if(action === "file") return seatTransactions.file(payload.id, payload.index);
  if(action === "verify") return seatTransactions.verify(payload.seat);
  if(action === "history") return seatTransactions.history();
  if(action === "deploy" || action === "restore") {
    if(payload.confirm !== true) throw new Error("请先确认文件操作");
    const confirm = await dialog.showMessageBox(mainWindow, {type:"warning",title:"冷咖啡 · 确认文件操作",message:action === "deploy" ? "将按预览写入席位包并保存原文件备份" : "将恢复此版本备份；冲突文件会中止操作", detail:seatTransactions.requireRoot(),buttons:["取消", "确认执行"],defaultId:0,cancelId:0});
    if(confirm.response !== 1) return {canceled:true};
    return action === "deploy" ? seatTransactions.deploy(payload.id) : seatTransactions.restore(payload.id);
  }
  throw new Error("未知文件操作");
});

handleTrusted("coldbrew:local-skills", async (_event, action, payload = {}) => {
  const id = String(payload.id || "");
  if (action === "list") return localAgentSkills.list();
  if (action === "select-default") {
    const profile = workbenchCore.LOCAL_AGENT_PROFILES.find((item) => item.id === id);
    const root = profile && localAgentSkills.suggestedSkillsRoot(id);
    if (!profile || !root) throw new Error("这个席位需要手动选择 Agent Skills 目录");
    return localAgentSkills.select(id, root);
  }
  if (action === "select-current") {
    const profile = workbenchCore.LOCAL_AGENT_PROFILES.find((item) => item.id === id);
    const root = typeof payload.root === "string" && path.isAbsolute(payload.root)
      ? payload.root : profile && localAgentSkills.suggestedSkillsRoot(id);
    if (!profile || !root) throw new Error("请选择 Agent 实际加载的绝对 Skills 目录");
    return localAgentSkills.select(id, root, { explicit: true });
  }
  if (action === "choose") {
    const profile = workbenchCore.LOCAL_AGENT_PROFILES.find((item) => item.id === id);
    if (!profile) throw new Error("未知本地 Agent 技能包");
    const result = await dialog.showOpenDialog(mainWindow, {
      title: `选择 ${profile.agent} 实际加载的 Skills 目录`,
      properties: ["openDirectory", "createDirectory"],
    });
    return result.canceled ? { canceled: true } : localAgentSkills.select(id, result.filePaths[0], { explicit: true });
  }
  if (action === "preview") return localAgentSkills.preview(id);
  if (action === "install") {
    if (payload.confirm !== true) throw new Error("请先预览并确认本地技能文件");
    const install = localAgentSkills.installInfo(id, payload.planId);
    const confirm = await dialog.showMessageBox(mainWindow, {
      type: "warning", title: "冷咖啡 · 本地技能安装",
      message: `备份并写入 ${install.profile}`,
      detail: install.installFile,
      buttons: ["取消", "备份并安装"], defaultId: 0, cancelId: 0,
    });
    return confirm.response === 1 ? localAgentSkills.deploy(id, payload.planId) : { canceled: true };
  }
  if (action === "verify") return localAgentSkills.verify(id);
  if (action === "history") return localAgentSkills.history(id);
  if (action === "restore") {
    if (payload.confirm !== true) throw new Error("请先确认恢复");
    const history = localAgentSkills.history(id);
    const entry = history.find((item) => item.id === payload.transactionId && item.status === "applied");
    if (!entry) throw new Error("没有找到可恢复的安装版本");
    const confirm = await dialog.showMessageBox(mainWindow, {
      type: "warning", title: "冷咖啡 · 恢复本地技能",
      message: "恢复这份技能文件写入前的状态？",
      detail: entry.id,
      buttons: ["取消", "恢复"], defaultId: 0, cancelId: 0,
    });
    return confirm.response === 1 ? localAgentSkills.restore(id, entry.id) : { canceled: true };
  }
  throw new Error("未知本地技能操作");
});

// The relay adapter starts in deterministic preview mode. The API-first screen
// explicitly switches it to OpenAI-compatible mode after the customer enters
// a base URL and API key; no credential is bundled in the release.
handleTrusted("coldbrew:relay", async (_event, action, payload = {}) => {
  if (action === "status") return relayAdapter.status();
  if (action === "providers") return relayAdapter.providerPresets();
  if (action === "models") return relayAdapter.models();
  if (action === "test") return relayAdapter.testConnection();
  if (action === "catalog") return relayAdapter.catalog();
  if (action === "entitlement") return relayAdapter.entitlement(payload);
  if (action === "usage") return relayAdapter.usage(payload);
  if (action === "preflight") return relayAdapter.preflight(payload);
  if (action === "submit") return relayAdapter.submit(payload);
  if (action === "configure") {
    // Configuration is held in the main process only. The API key is never
    // written to the repository or returned by status().
    return relayAdapter.reconfigure(payload);
  }
  throw new Error("未知中转操作");
});

handleTrusted("coldbrew:tools-health", (_event, payload = {}) => healthCheckTools(payload?.ids));
handleTrusted("coldbrew:workflow-templates", () => workflowEngine.templates());
handleTrusted("coldbrew:workflows", () => workflowEngine.templates());
handleTrusted("coldbrew:workflow-plan", (_event, payload = {}) => planWorkflow(payload));
handleTrusted("coldbrew:workflow-start", (_event, payload = {}) => workflowEngine.start(payload));
handleTrusted("coldbrew:workflow-status", (_event, taskId) => workflowEngine.get(taskId));
handleTrusted("coldbrew:workflow-list", () => workflowEngine.list());
handleTrusted("coldbrew:workflow-pause", (_event, taskId) => workflowEngine.pause(taskId));
handleTrusted("coldbrew:workflow-resume", (_event, payload = {}) => {
  const id = payload?.id || payload?.taskId || payload;
  return workflowEngine.resume(id, payload?.input || {});
});
handleTrusted("coldbrew:workflow-cancel", (_event, taskId) => workflowEngine.cancel(taskId));
handleTrusted("coldbrew:workflow-clear", (_event, taskId) => workflowEngine.clear(taskId));
handleTrusted("coldbrew:ida-status", (_event, payload = {}) => idaMcp.probeIdaMcp(payload));
handleTrusted("coldbrew:ida-call", (_event, payload = {}) => {
  const tool = payload?.tool || payload?.name;
  if (!tool) throw new Error("IDA MCP 工具名不能为空。");
  return idaMcp.callIdaMcp(tool, payload.args || payload.arguments || {}, payload);
});

handleTrusted("coldbrew:compose", (_event, payload) => workbenchCore.compose(payload));
handleTrusted("coldbrew:evaluate", (_event, answer, options) => workbenchCore.evaluate(answer, options));

handleTrusted("coldbrew:inspect", () => seatRuntime.inspectAll());

handleTrusted("coldbrew:gemini", (_event, verb, payload = {}) => geminiSeat.run(verb, payload.home));
handleTrusted("coldbrew:seat", (_event, seatId, verb, payload = {}) => seatRuntime.run(String(seatId || ""), verb, payload.home));

handleTrusted("coldbrew:toolbox", async (_event, payload = {}) => {
  const action = String(payload.action || "status");
  if (action === "status") return idaToolbox.status();
  if (action === "install" || action === "uninstall") {
    const current = idaToolbox.status();
    const confirm = await dialog.showMessageBox(mainWindow, {
      type: "warning",
      title: "冷咖啡 · IDA 汉化",
      message: action === "install" ? "把中文放进 IDA 的插件文件夹" : "卸掉中文。你的 zh_cn_user.json 留着。",
      detail: current.target,
      buttons: ["取消", "就这么做"],
      defaultId: 0,
      cancelId: 0,
    });
    if (confirm.response !== 1) return { canceled: true, ...current };
    return action === "install" ? idaToolbox.install() : idaToolbox.uninstall();
  }
  if (action === "reveal") {
    const current = idaToolbox.status();
    if (!current.targetExists) throw new Error("还没有插件文件夹，先装一次中文");
    const opened = await shell.openPath(current.target);
    if (opened) throw new Error(opened);
    return current;
  }
  if (action === "mcp-status") return idaMcp.status();
  if (action === "mcp-install" || action === "mcp-uninstall") {
    const current = idaMcp.status();
    const confirm = await dialog.showMessageBox(mainWindow, {
      type: "warning",
      title: "冷咖啡 · IDA MCP",
      message: action === "mcp-install" ? "把 IDA 的连接写进你正在用的软件" : "从这些软件里去掉 IDA 的连接",
      detail: `${current.url}\n只改这一项连接。豆包要自己在连接器里填。`,
      buttons: ["取消", "就这么做"],
      defaultId: 0,
      cancelId: 0,
    });
    if (confirm.response !== 1) return { canceled: true, ...current };
    return action === "mcp-install" ? idaMcp.installClients() : idaMcp.uninstallClients();
  }
  if (action === "mcp-plugin" || action === "mcp-plugin-uninstall") {
    const current = idaMcp.status();
    const confirm = await dialog.showMessageBox(mainWindow, {
      type: "warning",
      title: "冷咖啡 · IDA MCP 插件",
      message: action === "mcp-plugin" ? "把连接插件放进 IDA 的插件文件夹" : "从插件文件夹里拿掉连接插件",
      detail: current.plugin.target,
      buttons: ["取消", "就这么做"],
      defaultId: 0,
      cancelId: 0,
    });
    if (confirm.response !== 1) return { canceled: true, ...current };
    if (action === "mcp-plugin-uninstall") return idaMcp.uninstallPlugin();
    const source = await idaMcp.installPackage();
    return idaMcp.installPlugin({ pluginSource: source });
  }
  throw new Error("未知工具箱操作");
});

handleTrusted("coldbrew:original-toolbox", async (_event, action, payload = {}) => {
  const engine = getOriginalToolbox();
  if (action === "catalog") return engine.catalog();
  if (action === "start") return engine.start(payload.name, payload.arguments || {});
  if (action === "status") return engine.get(payload.id);
  if (action === "list") return engine.list();
  if (action === "cancel") return engine.cancel(payload.id);
  if (action === "import") {
    const picked = await dialog.showOpenDialog(mainWindow, { title: "选择要分析的样本（保留原件，复制到工具箱工作目录）", properties: ["openFile"] });
    return picked.canceled ? { canceled: true } : engine.importSample(picked.filePaths[0]);
  }
  if (action === "agent") {
    const input = { goal: String(payload.goal || "").slice(0, 8000), target: String(payload.target || ""), modelId: String(payload.modelId || ""), maxRounds: payload.maxRounds || 8, idaUrl: payload.idaUrl ? String(payload.idaUrl) : undefined };
    if (!input.target) throw new Error("先填写目标或选一个样本");
    if (relayAdapter.status().mode === "preview") throw new Error("先到中转页填写 API Key 并验证模型");
    return engine.start("ai_task", input, ctx => runAgent(engine, relayAdapter, input, ctx));
  }
  if (action === "connection") {
    if (process.env.PORTABLE_EXECUTABLE_FILE) {
      // A portable launcher's extraction directory is temporary. Export only
      // our own small server modules to a stable workspace instead.
      const target = engine.directory(path.join("mcp-runtime", require("node:crypto").randomUUID()));
      const source = path.join(process.resourcesPath, "toolbox");
      for (const name of fs.readdirSync(source).filter(name => name.endsWith(".js") || name === "SKILL.md")) fs.writeFileSync(path.join(target, name), fs.readFileSync(path.join(source, name)), { flag: "wx" });
      return { mcpServers: { "coldcoffee-toolbox": { command: "node", args: [path.join(target, "mcp.js"), "--workspace", engine.workspace] } } };
    }
    return { mcpServers: { "coldcoffee-toolbox": {
      command: process.execPath,
      args: [app.isPackaged ? path.join(process.resourcesPath, "toolbox", "mcp.js") : path.join(__dirname, "lib", "toolbox", "mcp.js"), "--workspace", engine.workspace],
      env: { ELECTRON_RUN_AS_NODE: "1" },
    } } };
  }
  if (action === "skill") return fs.readFileSync(path.join(TOOLBOX_ROOT, "SKILL.md"), "utf8");
  if (action === "export-skill" || action === "export-task") {
    const task = action === "export-task" ? engine.get(payload.id) : null;
    const fileName = task ? `coldcoffee-${task.id}.json` : "coldcoffee-toolbox-SKILL.md";
    const result = await dialog.showSaveDialog(mainWindow, { title: task ? "导出实际运行结果" : "导出原创工具 skill", defaultPath: path.join(engine.workspace, fileName) });
    if (result.canceled || !result.filePath) return { canceled: true };
    const text = task ? JSON.stringify(task, null, 2) : fs.readFileSync(path.join(TOOLBOX_ROOT, "SKILL.md"), "utf8");
    fs.writeFileSync(result.filePath, text, "utf8");
    return { file: result.filePath };
  }
  if (action === "report") {
    const task = engine.get(payload.id);
    if (!task.report) throw new Error("报告尚未生成");
    const target = path.join(engine.workspace, task.report.directory);
    const error = await shell.openPath(target); if (error) throw new Error(error);
    return { directory: target };
  }
  throw new Error("未知原创工具箱操作");
});

handleTrusted("coldbrew:beginner", async (_event, action, payload = {}) => {
  if (action === "catalog" || action === "upstream-catalog") return require("./lib/upstream-skills").catalog();
  if (action === "upstream-status") return beginner.statusOne(String(payload.seat || ""));
  if (action === "upstream-prepare") return beginner.prepareOne(String(payload.seat || ""), { confirm: payload.confirm === true });
  if (action === "scan") {
    const links = beginner.collectShortcuts();
    return beginner.scanAll().map((row) => ({ ...row, launchers: row.ok ? beginner.launchersFrom(row.seat, links) : [] }));
  }
  if (action === "install") return beginner.installOne(String(payload.seat || ""), { confirm: payload.confirm === true });
  if (action === "uninstall") return beginner.uninstallOne(String(payload.seat || ""), { confirm: payload.confirm === true });
  if (action === "open-cockpit") {
    const snapshot = beginner.cockpitSnapshot();
    const pushSnapshot = (win) => {
      if (!win || win.isDestroyed()) return;
      const serialized = JSON.stringify(snapshot).replace(/<\//g, "<\\/");
      win.webContents.executeJavaScript(`window.__applyCockpitSnapshot && window.__applyCockpitSnapshot(${serialized});`).catch(() => {});
    };
    if (cockpitWindow && !cockpitWindow.isDestroyed()) {
      if (cockpitWindow.isMinimized()) cockpitWindow.restore();
      cockpitWindow.show();
      cockpitWindow.focus();
      pushSnapshot(cockpitWindow);
      return { ok: true, focused: true };
    }
    const room = screen.getPrimaryDisplay().workAreaSize;
    cockpitWindow = new BrowserWindow({
      width: Math.min(1380, room.width),
      height: Math.min(900, room.height),
      minWidth: Math.min(760, room.width),
      minHeight: Math.min(560, room.height),
      backgroundColor: "#07060B",
      title: "冷咖啡 v5.0 · WorkBuddy 暗夜紫绯战情指挥舱",
      icon: BRAND_ICON_PATH,
      autoHideMenuBar: true,
      show: false,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    protectWindow(cockpitWindow);
    cockpitWindow.on("closed", () => { cockpitWindow = null; });
    cockpitWindow.webContents.on("did-finish-load", () => pushSnapshot(cockpitWindow));
    cockpitWindow.once("ready-to-show", () => {
      if (cockpitWindow && !cockpitWindow.isDestroyed()) {
        cockpitWindow.show();
        cockpitWindow.focus();
      }
    });
    await cockpitWindow.loadFile(path.join(__dirname, "lib", "workbuddy-cockpit", "cockpit.html"));
    return { ok: true, opened: true };
  }
  if (action === "open") {
    const seat = String(payload.seat || "");
    const hit = beginner.matchLauncher(seat, payload.path);
    const opened = await shell.openPath(hit.path);
    if (opened) throw new Error(opened);
    return { ok: true, name: hit.name };
  }
  throw new Error("未知小白操作");
});

handleTrusted("coldbrew:open-docs", async () => {
  const packagedDocs = path.join(process.resourcesPath, "public", "docs", "index.html");
  const localDocs = path.resolve(__dirname, "..", "..", "docs", "index.html");
  const target = app.isPackaged && fs.existsSync(packagedDocs) ? packagedDocs : localDocs;
  if (fs.existsSync(target)) {
    await shell.openPath(target);
    return target;
  }
  await shell.openExternal("https://github.com/3641397194-wq/gpt6-Astra");
  return "https://github.com/3641397194-wq/gpt6-Astra";
});

handleTrusted("coldbrew:open-external", async (_event, value) => {
  const url = String(value || "").trim();
  if (!allowedExternalUrl(url)) throw new Error("这个链接未列入应用的官方入口");
  await shell.openExternal(url);
  return url;
});

handleTrusted("window:minimize", () => mainWindow?.minimize());
handleTrusted('window:view', (_event, action) => windowView.execute(action));
handleTrusted("window:maximize", () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) mainWindow.unmaximize(); else mainWindow.maximize();
  return mainWindow.isMaximized();
});
handleTrusted("window:close", () => mainWindow?.close());

const SPLASH_DURATION_MS = 2500;
const PASSIVE_SHOW_MS = 1800;

function handoffSplashToMain() {
  const showMain = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (PASSIVE_PREVIEW) {
      mainWindow.showInactive();
      return;
    }
    const canFadeMain = typeof mainWindow.setOpacity === "function" && typeof setInterval === "function";
    if (canFadeMain) {
      try { mainWindow.setOpacity(0); } catch {}
    }
    mainWindow.show();
    mainWindow.focus();
    if (!canFadeMain) return;
    let step = 0;
    const steps = 8;
    const fadeIn = setInterval(() => {
      if (!mainWindow || mainWindow.isDestroyed()) { clearInterval(fadeIn); return; }
      step += 1;
      try { mainWindow.setOpacity(Math.min(1, step / steps)); } catch {}
      if (step >= steps) clearInterval(fadeIn);
    }, 24);
  };

  if (PASSIVE_PREVIEW || !splashWindow || splashWindow.isDestroyed()) {
    if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close();
    showMain();
    return;
  }

  const canFadeSplash = typeof splashWindow.setOpacity === "function" && typeof setInterval === "function";
  if (!canFadeSplash) {
    splashWindow.close();
    showMain();
    return;
  }

  showMain();
  let step = 0;
  const steps = 8;
  const fadeOut = setInterval(() => {
    if (!splashWindow || splashWindow.isDestroyed()) { clearInterval(fadeOut); return; }
    step += 1;
    try { splashWindow.setOpacity(Math.max(0, 1 - step / steps)); } catch {}
    if (step >= steps) {
      clearInterval(fadeOut);
      if (splashWindow && !splashWindow.isDestroyed()) splashWindow.close();
    }
  }, 24);
}

app.whenReady().then(() => {
  applyMacDockIcon();
  if (!PASSIVE_PREVIEW) createSplash();
  createMain();
  if (process.argv.includes('--enable-coldcoffee-mcp')) {
    getWorkbenchMcp().enable().catch(() => console.warn('[冷咖啡 MCP] 本机接口启动失败，工作台可继续使用。'));
  }
  setTimeout(handoffSplashToMain, PASSIVE_PREVIEW ? PASSIVE_SHOW_MS : SPLASH_DURATION_MS);
});

app.on("window-all-closed", () => app.quit());
let gatewayQuitting = false;
app.on("before-quit", event => {
  workbenchMcp?.close();
  grokMemory?.disconnect();
  const stops = [];
  if (visualGateway) stops.push(visualGateway.stop());
  if (coldCoffeeKernel?.running) stops.push(coldCoffeeKernel.stop());
  if (stops.length && !gatewayQuitting) {
    event.preventDefault(); gatewayQuitting = true;
    Promise.allSettled(stops).finally(() => app.quit());
  }
});

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("coldbrew", {
  platform: process.platform,
  transaction: (action, payload) => ipcRenderer.invoke("coldbrew:transaction", action, payload),
  localSkills: (action, payload) => ipcRenderer.invoke("coldbrew:local-skills", action, payload),
  grokMemory: (action, payload) => ipcRenderer.invoke("coldbrew:grok-memory", action, payload),
  beginner: (action, payload) => ipcRenderer.invoke("coldbrew:beginner", action, payload),
  upstream: Object.freeze({
    catalog: () => ipcRenderer.invoke("coldbrew:beginner", "catalog"),
    status: (seat) => ipcRenderer.invoke("coldbrew:beginner", "upstream-status", { seat }),
    prepare: (seat, confirm) => ipcRenderer.invoke("coldbrew:beginner", "upstream-prepare", { seat, confirm: confirm === true }),
  }),
  relay: (action, payload) => ipcRenderer.invoke("coldbrew:relay", action, payload),
  workbenchMcp: action => ipcRenderer.invoke('coldbrew:workbench-mcp', action),
  gateway: (action, payload) => ipcRenderer.invoke('coldbrew:gateway', action, payload),
  onGateway: (fn) => {
    const listener = (_event, entry) => fn(entry);
    ipcRenderer.on('coldbrew:gateway-event', listener);
    return () => ipcRenderer.removeListener('coldbrew:gateway-event', listener);
  },
  kernel: Object.freeze({
    status: () => ipcRenderer.invoke("coldbrew:kernel-status"),
    snapshot: () => ipcRenderer.invoke("coldbrew:kernel-snapshot"),
    start: (options) => ipcRenderer.invoke("coldbrew:kernel-start", options),
    stop: () => ipcRenderer.invoke("coldbrew:kernel-stop"),
    setRoutes: (routes) => ipcRenderer.invoke("coldbrew:kernel-routes", routes),
    getSelfHeal: () => ipcRenderer.invoke("coldbrew:kernel-self-heal"),
    setSelfHeal: (config) => ipcRenderer.invoke("coldbrew:kernel-self-heal", config),
    getBudget: () => ipcRenderer.invoke("coldbrew:kernel-budget"),
    setBudget: (patch) => ipcRenderer.invoke("coldbrew:kernel-budget", patch),
    getChaos: () => ipcRenderer.invoke("coldbrew:kernel-chaos"),
    runChaos: (payload) => ipcRenderer.invoke("coldbrew:kernel-chaos", payload),
    getPlugins: () => ipcRenderer.invoke("coldbrew:kernel-plugins"),
    setPlugin: (patch) => ipcRenderer.invoke("coldbrew:kernel-plugins", patch),
    getLocalEngines: () => ipcRenderer.invoke("coldbrew:kernel-local-engines"),
    probeLocalEngines: (options) => ipcRenderer.invoke("coldbrew:kernel-local-engines", { probe: true, ...(options && typeof options === "object" ? options : {}) }),
    injectDemo: (options) => ipcRenderer.invoke("coldbrew:kernel-demo-inject", options),
    exportDiagnostics: (options) => ipcRenderer.invoke("coldbrew:kernel-diagnostics-export", options),
    exportOtlp: (options) => ipcRenderer.invoke("coldbrew:kernel-otlp", options),
    queryTraces: (options) => ipcRenderer.invoke("coldbrew:kernel-traces", options),
    relayStatus: () => ipcRenderer.invoke("coldbrew:kernel-relay-status"),
    probeRelay: (options) => ipcRenderer.invoke("coldbrew:kernel-relay-probe", options),
    switchModel: (modelOrPayload, options) => {
      const payload = typeof modelOrPayload === "string"
        ? { modelId: modelOrPayload, ...(options && typeof options === "object" ? options : {}) }
        : (modelOrPayload && typeof modelOrPayload === "object" ? modelOrPayload : {});
      return ipcRenderer.invoke("coldbrew:kernel-relay-switch", payload);
    },
    onEvent: (fn) => {
      if (typeof fn !== "function") return () => {};
      const listener = (_event, entry) => fn(entry);
      ipcRenderer.on("coldbrew:kernel-event", listener);
      return () => ipcRenderer.removeListener("coldbrew:kernel-event", listener);
    },
  }),
  compose: (payload) => ipcRenderer.invoke("coldbrew:compose", payload),
  evaluate: (answer, options) => ipcRenderer.invoke("coldbrew:evaluate", answer, options),
  meta: () => ipcRenderer.invoke("coldbrew:meta"),
  activate: (payload) => ipcRenderer.invoke("coldbrew:activate", payload),
  inspect: () => ipcRenderer.invoke("coldbrew:inspect"),
  gemini: (verb, payload) => ipcRenderer.invoke("coldbrew:gemini", verb, payload),
  seat: (seatId, verb, payload) => ipcRenderer.invoke("coldbrew:seat", seatId, verb, payload),
  toolbox: (payload) => ipcRenderer.invoke("coldbrew:toolbox", payload),
  originalToolbox: (action, payload) => ipcRenderer.invoke("coldbrew:original-toolbox", action, payload),
  onOriginalToolbox: (fn) => {
    const listener = (_event, entry) => fn(entry);
    ipcRenderer.on("coldbrew:original-toolbox-event", listener);
    return () => ipcRenderer.removeListener("coldbrew:original-toolbox-event", listener);
  },
  toolsHealth: (payload) => ipcRenderer.invoke("coldbrew:tools-health", payload),
  workflowTemplates: () => ipcRenderer.invoke("coldbrew:workflow-templates"),
  workflows: () => ipcRenderer.invoke("coldbrew:workflows"),
  workflowPlan: (payload) => ipcRenderer.invoke("coldbrew:workflow-plan", payload),
  workflowStart: (payload) => ipcRenderer.invoke("coldbrew:workflow-start", payload),
  startWorkflow: (payload) => ipcRenderer.invoke("coldbrew:workflow-start", payload),
  workflowStatus: (taskId) => ipcRenderer.invoke("coldbrew:workflow-status", taskId),
  getWorkflow: (taskId) => ipcRenderer.invoke("coldbrew:workflow-status", taskId),
  workflowList: () => ipcRenderer.invoke("coldbrew:workflow-list"),
  workflowPause: (taskId) => ipcRenderer.invoke("coldbrew:workflow-pause", taskId),
  workflowResume: (taskId, input) => ipcRenderer.invoke("coldbrew:workflow-resume", { id: taskId, input }),
  workflowCancel: (taskId) => ipcRenderer.invoke("coldbrew:workflow-cancel", taskId),
  cancelWorkflow: (taskId) => ipcRenderer.invoke("coldbrew:workflow-cancel", taskId),
  workflowClear: (taskId) => ipcRenderer.invoke("coldbrew:workflow-clear", taskId),
  idaStatus: (payload) => ipcRenderer.invoke("coldbrew:ida-status", payload),
  idaCall: (payload) => ipcRenderer.invoke("coldbrew:ida-call", payload),
  onWorkflow: (fn) => {
    const listener = (_event, entry) => fn(entry);
    ipcRenderer.on("coldbrew:workflow-event", listener);
    return () => ipcRenderer.removeListener("coldbrew:workflow-event", listener);
  },
  onWorkflowEvent: (fn) => {
    const listener = (_event, entry) => fn(entry);
    ipcRenderer.on("coldbrew:workflow-event", listener);
    return () => ipcRenderer.removeListener("coldbrew:workflow-event", listener);
  },
  openDocs: () => ipcRenderer.invoke("coldbrew:open-docs"),
  openExternal: (url) => ipcRenderer.invoke("coldbrew:open-external", url),
  minimize: () => ipcRenderer.invoke("window:minimize"),
  view: (action) => ipcRenderer.invoke('window:view', action),
  onView: (fn) => {
    const listener = (_event, state) => fn(state);
    ipcRenderer.on('window:view-changed', listener);
    return () => ipcRenderer.removeListener('window:view-changed', listener);
  },
  maximize: () => ipcRenderer.invoke("window:maximize"),
  close: () => ipcRenderer.invoke("window:close"),
});

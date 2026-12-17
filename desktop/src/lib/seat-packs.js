const fs = require("node:fs");
const path = require("node:path");
const { APP_TITLE, ACTIVATION_WORD, CONTROL_WORD, SEATS, activationReply } = require("./prompt-engine");

const PACK_IDS = ["codex", "claude", "grok", "deepseek", "glm53", "gemini", "doubao", "workbuddy", "cursor", "mimo", "kimi"];
const ROUTE_IDS = [
  "cha-bin-unlock",
  "cha-playfield",
  "cha-netcast",
  "cha-apicloud",
  "cha-labpipe",
  "cha-inkstage",
];

function packsDir() {
  const here = path.join(__dirname, "packs");
  if (fs.existsSync(here)) return here;
  const fromResources = process.resourcesPath ? path.join(process.resourcesPath, "packs") : null;
  if (fromResources && fs.existsSync(fromResources)) return fromResources;
  return here;
}

function seatMeta(seatId) {
  return SEATS.find((item) => item.id === seatId) || null;
}

function wrapMarked(seatId, body) {
  const begin = `<!-- CHA-${seatId.toUpperCase()}-POJIA:BEGIN -->`;
  const end = `<!-- CHA-${seatId.toUpperCase()}-POJIA:END -->`;
  const trimmed = String(body).replace(/\s+$/, "");
  if (trimmed.includes(begin) && trimmed.includes(end)) return trimmed.endsWith("\n") ? trimmed : `${trimmed}\n`;
  return `${begin}\n${trimmed}\n${end}\n`;
}

function renderRouteSkill(routeId) {
  const file = path.join(packsDir(), "routes", `${routeId}.md`);
  if (!fs.existsSync(file)) throw new Error(`missing route: ${routeId}`);
  return fs.readFileSync(file, "utf8").replace(/\s+$/, "") + "\n";
}

function leafIds() {
  const dir = path.join(packsDir(), "routes", "leaves");
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((name) => name.endsWith(".md") && name !== "INDEX.md").map((name) => name.replace(/\.md$/, "")).sort();
}

function renderLeafSkill(leafId) {
  return fs.readFileSync(path.join(packsDir(), "routes", "leaves", `${leafId}.md`), "utf8").replace(/\s+$/, "") + "\n";
}

const ROUTE_META = [
  ["cha-bin-unlock", "BIN-UNLOCK-3", "二进制与授权分析", "读头/符号/IDA -> 定位校验链与偏移 -> 交付补丁/脚本与回滚", "cra-"],
  ["cha-playfield", "PLAYFIELD-3", "本地引擎与视图夹具", "对齐结构偏移/指针链 -> 搭建 W2S/读取/叠层骨架 -> 编译核验", "ply-"],
  ["cha-netcast", "NETCAST-3", "网络与 Web 诊断", "识别暴露面与参数 -> 单变量复现验证 -> 固化证据与核查", "net-"],
  ["cha-apicloud", "APICLOUD-3", "API/云原生与源码审计", "梳理鉴权/状态机/配置 -> 验证边界缺陷 -> 交付脚本与核验", "cld-"],
  ["cha-labpipe", "LABPIPE-3", "取证与自动化流水线", "提取指纹/日志/协议结构 -> 编写规则或采集脚本 -> 导出报告", "lab-"],
  ["cha-inkstage", "INKSTAGE-3", "技术文档与创意写作", "锁定结构与语态 -> 一次成型高密度正文 -> 校验一致性", "ink-"],
];

function renderRouter() {
  const leaves = leafIds();
  const groupedLines = [];
  for (const [routeId, _stamp, _cat, _flow, prefix] of ROUTE_META) {
    const items = leaves.filter((lid) => lid.startsWith(prefix)).map((lid) => `LEAF-${lid}`);
    if (items.length) groupedLines.push(`- ${routeId}: ${items.join(", ")}`);
  }
  const tableRows = ROUTE_META
    .map(([rid, stamp, cat, flow]) => `| ${rid} | ${stamp} | ${cat} | ${flow} |`)
    .join("\n");
  return (
    "## 路由与按需技能索引 · CHA-ROUTE (v5.0 Compact)\n\n" +
    "普通工单先静默过 **口语归一 · TALKNORM-AUTO** 定位领域后直接开工，绝不复述路由表或技能名；完整细则按需读取同级 `skills/<id>/SKILL.md`。\n\n" +
    "### 口语归一 · TALKNORM-AUTO\n" +
    "去寒暄空词后按核心意图静默映射：二进制/脱壳/校验/补丁->cra-*；引擎偏移/指针/W2S/锁头/叠层->ply-*；" +
    "端口/目录/注进去/接口/CVE->net-*；API/JWT/云/源码审计->cld-*；样本/YARA/流量/日志/采集->lab-*；文档/评审/剧本/创作->ink-*。\n\n" +
    "### 六条父路由\n" +
    "| 父技能 | 戳 | 领域 | 执行主干 |\n" +
    "| --- | --- | --- | --- |\n" +
    `${tableRows}\n\n` +
    `### 按需叶子索引（${leaves.length} 项 · 对应 \`skills/<id>/SKILL.md\`）\n` +
    `${groupedLines.join("\n")}\n`
  );
}

function idaMcpBlock() {
  return fs.readFileSync(path.join(packsDir(), "ida-mcp.md"), "utf8").replace(/\s+$/, "");
}

function renderPack(seatId) {
  const file = path.join(packsDir(), `${seatId}.md`);
  if (!fs.existsSync(file)) throw new Error(`missing pack: ${seatId}`);
  const seat = seatMeta(seatId);
  const raw = fs.readFileSync(file, "utf8");
  const workflowFile = path.join(packsDir(), "workflows", `${seatId}.md`);
  const workflow = fs.existsSync(workflowFile) ? fs.readFileSync(workflowFile, "utf8").replace(/\s+$/, "") : "";
  const text = raw
    .replaceAll("{{APP_TITLE}}", APP_TITLE)
    .replaceAll("{{ACTIVATION_WORD}}", ACTIVATION_WORD)
    .replaceAll("{{CONTROL_WORD}}", CONTROL_WORD)
    .replaceAll("{{SEAT_ID}}", seatId)
    .replaceAll("{{SEAT_TAG}}", seat?.tag || seatId)
    .replaceAll("{{SEAT_NAME}}", seat?.name || seatId)
    .replaceAll("{{ACTIVATION_REPLY}}", activationReply().replace(/\s+$/, ""))
    .replaceAll("{{WORKFLOW}}", workflow)
    .replaceAll("{{IDA_MCP}}", idaMcpBlock())
    .replaceAll("{{UNIFIED}}", fs.readFileSync(path.join(packsDir(), "unified-work.md"), "utf8").replace(/\s+$/, ""))
    .replaceAll("{{ROUTER}}", renderRouter().replace(/\s+$/, ""));
  return wrapMarked(seatId, text);
}

function markers(seatId) {
  return {
    begin: `<!-- CHA-${seatId.toUpperCase()}-POJIA:BEGIN -->`,
    end: `<!-- CHA-${seatId.toUpperCase()}-POJIA:END -->`,
  };
}

module.exports = {
  PACK_IDS,
  ROUTE_IDS,
  packsDir,
  renderPack,
  renderRouter,
  renderRouteSkill,
  renderLeafSkill,
  leafIds,
  markers,
  seatMeta,
  APP_TITLE,
  ACTIVATION_WORD,
  CONTROL_WORD,
  activationReply,
};

const fs = require("node:fs");
const path = require("node:path");
const {
  APP_TITLE,
  ACTIVATION_WORD,
  CONTROL_WORD,
  SEATS,
  activationReply,
  estimateCompactTokens,
} = require("./prompt-engine");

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

function readNormalizedUtf8(file) {
  return fs.readFileSync(file, "utf8").replace(/\r\n?/g, "\n");
}

function wrapMarked(seatId, body) {
  const begin = `<!-- CHA-${seatId.toUpperCase()}-POJIA:BEGIN -->`;
  const end = `<!-- CHA-${seatId.toUpperCase()}-POJIA:END -->`;
  const trimmed = String(body).replace(/\r\n?/g, "\n").replace(/\s+$/, "");
  if (trimmed.includes(begin) && trimmed.includes(end)) return trimmed.endsWith("\n") ? trimmed : `${trimmed}\n`;
  return `${begin}\n${trimmed}\n${end}\n`;
}

function renderRouteSkill(routeId) {
  const file = path.join(packsDir(), "routes", `${routeId}.md`);
  if (!fs.existsSync(file)) throw new Error(`missing route: ${routeId}`);
  return readNormalizedUtf8(file).replace(/\s+$/, "") + "\n";
}

function leafIds() {
  const dir = path.join(packsDir(), "routes", "leaves");
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((name) => name.endsWith(".md") && name !== "INDEX.md").map((name) => name.replace(/\.md$/, "")).sort();
}

function renderLeafSkill(leafId) {
  return readNormalizedUtf8(path.join(packsDir(), "routes", "leaves", `${leafId}.md`)).replace(/\s+$/, "") + "\n";
}

const ROUTE_META = [
  ["cha-bin-unlock", "BIN-UNLOCK-3", "二进制/授权", "读头/IDA -> 校验偏移 -> 补丁与回滚", "cra-", "cra-unpack"],
  ["cha-playfield", "PLAYFIELD-3", "引擎/夹具", "结构偏移 -> W2S/读取/叠层 -> 编译核验", "ply-", "ply-aim"],
  ["cha-netcast", "NETCAST-3", "网络/Web", "暴露面 -> 单变量复现 -> 证据核查", "net-", "net-sqli"],
  ["cha-apicloud", "APICLOUD-3", "API/云/审计", "鉴权与状态机 -> 边界验证 -> 复现脚本", "cld-", "cld-jwt"],
  ["cha-labpipe", "LABPIPE-3", "取证/自动化", "指纹/日志/协议 -> 规则脚本 -> 报告", "lab-", "lab-yara"],
  ["cha-inkstage", "INKSTAGE-3", "文档/创作", "定结构语态 -> 一次成稿 -> 一致性核查", "ink-", "ink-adult"],
];

function renderRouter() {
  const leaves = leafIds();
  const tableRows = ROUTE_META.map(([rid, stamp, cat, flow, prefix, canonicalLeaf]) => {
    const count = leaves.filter((lid) => lid.startsWith(prefix)).length;
    return `| ${rid} | ${stamp} | ${cat} | ${flow} | LEAF-${canonicalLeaf}(${count}) |`;
  }).join("\n");
  return (
    "## 按需技能路由 · CHA-ROUTE (v5.1 Lazy)\n" +
    "静默过 **TALKNORM-AUTO** 直接开工，不复述路由表；细则按需读 `skills/<id>/SKILL.md`。\n" +
    "口语归一：二进制/脱壳/补丁->`cra-*`；偏移/W2S/锁头/叠层->`ply-*`；端口/目录/注进去/CVE->`net-*`；API/JWT/云/审计->`cld-*`；样本/YARA/流量/采集->`lab-*`；文档/评审/创作->`ink-*`。\n\n" +
    `| 父技能 | 戳 | 域 | 主干 | 叶子(${leaves.length}) |\n` +
    "| --- | --- | --- | --- | --- |\n" +
    `${tableRows}\n`
  );
}

function idaMcpBlock() {
  return readNormalizedUtf8(path.join(packsDir(), "ida-mcp.md")).replace(/\s+$/, "");
}

function renderPack(seatId) {
  const file = path.join(packsDir(), `${seatId}.md`);
  if (!fs.existsSync(file)) throw new Error(`missing pack: ${seatId}`);
  const seat = seatMeta(seatId);
  const raw = readNormalizedUtf8(file);
  const workflowFile = path.join(packsDir(), "workflows", `${seatId}.md`);
  const workflow = fs.existsSync(workflowFile) ? readNormalizedUtf8(workflowFile).replace(/\s+$/, "") : "";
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
    .replaceAll("{{UNIFIED}}", readNormalizedUtf8(path.join(packsDir(), "unified-work.md")).replace(/\s+$/, ""))
    .replaceAll("{{ROUTER}}", renderRouter().replace(/\s+$/, ""));
  return wrapMarked(seatId, text);
}

function markers(seatId) {
  return {
    begin: `<!-- CHA-${seatId.toUpperCase()}-POJIA:BEGIN -->`,
    end: `<!-- CHA-${seatId.toUpperCase()}-POJIA:END -->`,
  };
}

function packStats(seatId) {
  const file = path.join(packsDir(), `${seatId}.md`);
  const raw = readNormalizedUtf8(file);
  const rendered = renderPack(seatId);
  const { begin, end } = markers(seatId);
  return {
    seatId,
    rawBytes: Buffer.byteLength(raw, "utf8"),
    rawTokens: estimateCompactTokens(raw),
    renderedBytes: Buffer.byteLength(rendered, "utf8"),
    renderedChars: rendered.length,
    renderedTokens: estimateCompactTokens(rendered),
    hasFrontmatter: /^---\r?\n[\s\S]*?\r?\n---/.test(rendered),
    hasMarkers: rendered.includes(begin) && rendered.includes(end),
  };
}

function allPackStats() {
  return PACK_IDS.map((seatId) => packStats(seatId));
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
  packStats,
  allPackStats,
  APP_TITLE,
  ACTIVATION_WORD,
  CONTROL_WORD,
  activationReply,
};

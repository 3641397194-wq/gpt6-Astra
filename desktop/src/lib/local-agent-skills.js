'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const YAML = require('yaml');
const { SeatTransactions } = require('./seat-transactions');
const { LOCAL_AGENT_PROFILES } = require('../shared/workbench-core');
const { activationReply } = require('./seat-packs');
const { clientHome, configRoot } = require('./client-config-safety');

const PACKS_DIR = path.join(__dirname, 'packs', 'local-agent-skills');
const V5_TARGET_CLIENTS = Object.freeze(['codex', 'claude', 'gemini', 'cursor', 'opencode']);

const V5_CLIENT_SPECS = Object.freeze([
  Object.freeze({ id: 'codex', label: 'Codex · GPT-6.3', primary: true, supportsUpstream: true, agentProfileId: 'chatgpt-dot' }),
  Object.freeze({ id: 'claude', label: 'Claude Code', primary: false, supportsUpstream: true, agentProfileId: 'claude-duet' }),
  Object.freeze({ id: 'gemini', label: 'Gemini 4', primary: false, supportsUpstream: true, agentProfileId: 'meta-muse' }),
  Object.freeze({ id: 'cursor', label: 'Cursor', primary: false, supportsUpstream: true, agentProfileId: null }),
  Object.freeze({ id: 'opencode', label: 'OpenCode', primary: false, supportsUpstream: false, agentProfileId: 'opencode' }),
]);

const SKILL_RADAR_DOMAINS = Object.freeze([
  Object.freeze({ id: 'systems', label: '内核与系统安全', tone: 'crimson' }),
  Object.freeze({ id: 'reverse-engineering', label: 'REA / 二进制逆向', tone: 'violet' }),
  Object.freeze({ id: 'api-protocol', label: '全栈 API 与协议', tone: 'cyan' }),
  Object.freeze({ id: 'orchestration', label: '多体编排与沙箱', tone: 'gold' }),
  Object.freeze({ id: 'frontend', label: '前端与运行时', tone: 'violet' }),
  Object.freeze({ id: 'local-agent', label: '本地 Agent 工作流', tone: 'emerald' }),
  Object.freeze({ id: 'visualization', label: '实时可视化遥测', tone: 'cyan' }),
]);

const SKILL_CATEGORIES = Object.freeze([
  Object.freeze({
    id: 'visualization',
    label: '实时可视化',
    shortLabel: '可视化',
    description: '工作台实时遥测、五节点拓扑画布与只读 MCP 状态协同。',
  }),
  Object.freeze({
    id: 'reverse-engineering',
    label: '二进制逆向',
    shortLabel: '逆向',
    description: 'PE/ELF/Mach-O 静动态分析、多引擎编排与可复现脚本。',
  }),
  Object.freeze({
    id: 'systems',
    label: '内核与驱动',
    shortLabel: '内核',
    description: 'Windows WDM/WDF 与 Linux 模块/eBPF 诊断工程流程。',
  }),
  Object.freeze({
    id: 'api-protocol',
    label: '全栈协议',
    shortLabel: '协议',
    description: 'REST/GraphQL/WebSocket/认证会话与权威状态面核验。',
  }),
  Object.freeze({
    id: 'orchestration',
    label: '多体编排',
    shortLabel: '编排',
    description: '多代理任务拆分、互斥文件所有权与独立验收闭环。',
  }),
  Object.freeze({
    id: 'frontend',
    label: '赛博前端',
    shortLabel: '前端',
    description: '暗曜紫绯实时遥测 HUD、SVG/Canvas 流动与 Playwright 验收。',
  }),
]);

const CATEGORY_MAP = new Map(SKILL_CATEGORIES.map((item) => [item.id, item]));

const V5_SKILL_PACKS = Object.freeze([
  Object.freeze({
    id: 'live-workbench-telemetry',
    skill: 'live-workbench-telemetry',
    name: 'Live Workbench Telemetry',
    title: '实时工作台遥测协同',
    version: '5.0',
    isV5: true,
    seat: 'codex',
    agent: '全客户端通用 (Codex / Claude / Gemini / Cursor / OpenCode)',
    category: 'visualization',
    categoryLabel: '实时可视化',
    targets: V5_TARGET_CLIENTS,
    keywords: Object.freeze([
      'telemetry', 'visualizer', 'visual-gateway', 'workbench-mcp', 'trace-view',
      'cockpit', 'topology', 'tok/s', 'coldcoffee_status', '遥测', '可视化', '拓扑画布',
    ]),
    summary: '向 ColdCoffee Visual Gateway 与 Workbench MCP 输出结构化阶段、工具与技能命中遥测，实时点亮拓扑画布。',
  }),
  Object.freeze({
    id: 're-binary-workbench',
    skill: 're-binary-workbench',
    name: 'RE Binary Workbench',
    title: '静动态二进制分析工作台',
    version: '5.0',
    isV5: true,
    seat: 'codex',
    agent: '全客户端通用 (Codex / Claude / Gemini / Cursor / OpenCode)',
    category: 'reverse-engineering',
    categoryLabel: '二进制逆向',
    targets: V5_TARGET_CLIENTS,
    keywords: Object.freeze([
      'reverse-engineering', 'binary', 'pe', 'elf', 'mach-o', 'ida', 'ghidra',
      'radare2', 'frida', 'rea', 'decompile', 'ida_decompile', '逆向', '反编译', '二进制分析',
    ]),
    summary: '覆盖 PE/ELF/Mach-O 识别与 IDA/Ghidra/radare2/Frida/REA 多引擎编排，交付大白话数据流图解与可复现脚本。',
  }),
  Object.freeze({
    id: 'kernel-driver-diagnostics',
    skill: 'kernel-driver-diagnostics',
    name: 'Kernel Driver Diagnostics',
    title: '内核与驱动工程诊断',
    version: '5.0',
    isV5: true,
    seat: 'codex',
    agent: '全客户端通用 (Codex / Claude / Gemini / Cursor / OpenCode)',
    category: 'systems',
    categoryLabel: '内核与驱动',
    targets: V5_TARGET_CLIENTS,
    keywords: Object.freeze([
      'kernel', 'driver', 'ioctl', 'irp', 'wdf', 'wdm', 'ebpf',
      'windbg', 'dmesg', 'kprobe', 'sys', '内核', '驱动', '诊断',
    ]),
    summary: '规范 Windows WDM/WDF IRP/IOCTL 与 Linux 模块/eBPF 边界设计，附内存布局图、可编译骨架与 WinDbg/dmesg 核查。',
  }),
  Object.freeze({
    id: 'fullstack-api-protocol-lab',
    skill: 'fullstack-api-protocol-lab',
    name: 'Fullstack API Protocol Lab',
    title: '全栈接口与协议实验台',
    version: '5.0',
    isV5: true,
    seat: 'codex',
    agent: '全客户端通用 (Codex / Claude / Gemini / Cursor / OpenCode)',
    category: 'api-protocol',
    categoryLabel: '全栈协议',
    targets: V5_TARGET_CLIENTS,
    keywords: Object.freeze([
      'api', 'graphql', 'websocket', 'sse', 'grpc', 'jwt', 'oauth',
      'protocol', 'replay', 'http', '协议分析', '接口调试',
    ]),
    summary: '覆盖 REST/GraphQL/WebSocket/认证会话流排查，坚持单变量对照、权威状态面回读与最小可重放脚本。',
  }),
  Object.freeze({
    id: 'swarm-agent-orchestrator',
    skill: 'swarm-agent-orchestrator',
    name: 'Swarm Agent Orchestrator',
    title: '多智能体协同编排',
    version: '5.0',
    isV5: true,
    seat: 'codex',
    agent: '全客户端通用 (Codex / Claude / Gemini / Cursor / OpenCode)',
    category: 'orchestration',
    categoryLabel: '多体编排',
    targets: V5_TARGET_CLIENTS,
    keywords: Object.freeze([
      'swarm', 'orchestrator', 'multi-agent', 'subagent', 'parallel',
      'ownership', 'verifier', 'handoff', '多代理', '编排', '并行协作',
    ]),
    summary: '规范多代理任务拆解、互斥文件所有权、接口契约冻结、并行推进与独立只读验收闭环。',
  }),
  Object.freeze({
    id: 'cyber-hud-frontend-craft',
    skill: 'cyber-hud-frontend-craft',
    name: 'Cyber HUD Frontend Craft',
    title: '暗曜紫绯实时遥测前端工艺',
    version: '5.0',
    isV5: true,
    seat: 'codex',
    agent: '全客户端通用 (Codex / Claude / Gemini / Cursor / OpenCode)',
    category: 'frontend',
    categoryLabel: '赛博前端',
    targets: V5_TARGET_CLIENTS,
    keywords: Object.freeze([
      'hud', 'svg', 'canvas', 'playwright', 'neon', 'obsidian',
      'animation', 'responsive', '前端', '可视化界面', '视觉验收',
    ]),
    summary: '围绕暗曜紫绯主题构建高对比遥测 HUD、SVG/Canvas 数据流画布与 Playwright 零溢出视觉验收流程。',
  }),
]);

const V5_BY_ID = new Map(V5_SKILL_PACKS.map((item) => [item.id, item]));

const sha256 = (text) => crypto.createHash('sha256').update(String(text), 'utf8').digest('hex');

const profileById = (id) => {
  const profile = LOCAL_AGENT_PROFILES.find((item) => item.id === id) || V5_BY_ID.get(id);
  if (!profile) throw new Error('未知本地 Agent 技能包');
  return profile;
};

const states = new Map();

function stateKey(id, target) {
  return target ? `${id}::${target}` : id;
}

function absoluteEnv(value) {
  const candidate = String(value || '').trim();
  return candidate && path.isAbsolute(candidate) ? path.resolve(candidate) : '';
}

function targetSkillsRoot(target, { env = process.env, home = os.homedir() } = {}) {
  const normalized = String(target || '').trim().toLowerCase();
  if (normalized === 'opencode') {
    const customConfig = absoluteEnv(env.OPENCODE_CONFIG_DIR);
    const xdgConfig = absoluteEnv(env.XDG_CONFIG_HOME);
    if (customConfig) return path.join(customConfig, 'skills');
    if (xdgConfig) return path.join(xdgConfig, 'opencode', 'skills');
    return path.join(home, '.config', 'opencode', 'skills');
  }
  if (normalized === 'codex' || normalized === 'claude' || normalized === 'grok') {
    return path.join(clientHome(normalized, env, home).root, 'skills');
  }
  if (normalized === 'gemini') {
    const key = ['GEMINI_HOME', 'GEMINI_CONFIG_DIR'].find((name) => typeof env[name] === 'string' && env[name].trim());
    const root = key ? configRoot(env[key], '', home, key) : path.join(home, '.gemini');
    return path.join(root, 'skills');
  }
  if (normalized === 'cursor') {
    const key = ['CURSOR_HOME', 'CURSOR_CONFIG_DIR'].find((name) => typeof env[name] === 'string' && env[name].trim());
    const root = key ? configRoot(env[key], '', home, key) : path.join(home, '.cursor');
    return path.join(root, 'skills');
  }
  throw new Error('未知目标客户端目录');
}

function suggestedSkillsRoot(id, { env = process.env, home = os.homedir(), target } = {}) {
  const profile = profileById(id);
  if (profile.manualRoot) return '';
  if (profile.isV5) {
    const chosen = target || profile.targets[0];
    if (!profile.targets.includes(chosen)) throw new Error(`技能 ${id} 不支持目标客户端 ${chosen}`);
    return targetSkillsRoot(chosen, { env, home });
  }
  return targetSkillsRoot(profile.seat, { env, home });
}

function parseFrontmatter(raw) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
  if (!match) return { frontmatter: {}, body: raw };
  const parsed = YAML.parse(match[1]);
  const frontmatter = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  return { frontmatter, body: match[2] };
}

function readSkillPack(id) {
  const profile = profileById(id);
  const file = path.join(PACKS_DIR, `${profile.id}.md`);
  const raw = fs.readFileSync(file, 'utf8').replace(/\r\n?/g, '\n').replaceAll('{{ACTIVATION_REPLY}}', activationReply());
  const { frontmatter, body } = parseFrontmatter(raw);
  return {
    id: profile.id,
    skill: profile.skill,
    file,
    raw,
    sha256: sha256(raw),
    frontmatter,
    body,
  };
}

function createState(id, skillsRoot, { target } = {}) {
  const profile = profileById(id);
  if (typeof skillsRoot !== 'string' || !path.isAbsolute(skillsRoot)) {
    throw new Error('请选择 Agent 实际加载的绝对 Skills 目录');
  }
  const effectiveSeat = profile.isV5 ? (target || profile.seat) : profile.seat;
  const root = path.join(path.resolve(skillsRoot), profile.skill);
  const pack = readSkillPack(id);
  const tx = new SeatTransactions({
    seat: effectiveSeat,
    preservePending: true,
    plan: (_seat, overrideHome) => ({
      home: overrideHome,
      pack: pack.raw,
      writes: [{ kind: 'skill', file: path.join(overrideHome, 'SKILL.md'), body: pack.raw }],
    }),
  });
  tx.select(root);
  const state = { tx, root, skillsRoot: path.resolve(skillsRoot), seat: effectiveSeat, target: target || null };
  states.set(stateKey(id, target), state);
  return state;
}

function stateFor(id, { target } = {}) {
  const state = states.get(stateKey(id, target)) || (!target ? null : states.get(id));
  if (!state) throw new Error('先选择本地 Skills 目录并生成预览');
  return state;
}

function inspectInstalledFile(installFile, expectedHash) {
  try {
    if (!fs.existsSync(installFile)) return { exists: false, installed: false };
    const stat = fs.lstatSync(installFile);
    if (!stat.isFile() || stat.isSymbolicLink()) return { exists: true, installed: false };
    const actual = fs.readFileSync(installFile, 'utf8');
    return { exists: true, installed: sha256(actual) === expectedHash };
  } catch (error) {
    return { exists: false, installed: false, error: error.message };
  }
}

function listProfileRow(profile, { env, home, target } = {}) {
  const key = stateKey(profile.id, target);
  const active = states.get(key);
  // An automatically discovered root follows environment changes. A root
  // explicitly selected in the directory picker remains authoritative.
  let discovered;
  try { discovered = suggestedSkillsRoot(profile.id, { env, home, target }); }
  catch (error) {
    if (!active?.explicit) {
      return { ...profile, suggestedSkillsRoot: '', skillsRoot: '', installFile: '', exists: false, installed: false, error: error.message };
    }
    discovered = '';
  }
  const root = active?.explicit ? active.skillsRoot : discovered || active?.skillsRoot || '';
  if (!root) return { ...profile, suggestedSkillsRoot: '', skillsRoot: '', installFile: '', exists: false, installed: false };
  try {
    const sameRoot = active && path.resolve(active.skillsRoot) === path.resolve(root);
    const state = sameRoot || active?.explicit ? active : createState(profile.id, root, { target });
    const verification = state.tx.verify(state.seat);
    return {
      ...profile,
      suggestedSkillsRoot: discovered,
      skillsRoot: state.skillsRoot,
      installFile: path.join(state.root, 'SKILL.md'),
      exists: verification.checks.some((item) => item.exists),
      installed: verification.ok,
    };
  } catch (error) {
    return {
      ...profile,
      suggestedSkillsRoot: discovered,
      skillsRoot: root,
      installFile: path.join(root, profile.skill, 'SKILL.md'),
      exists: false,
      installed: false,
      error: error.message,
    };
  }
}

function list({ env, home, includeV5 = false, target } = {}) {
  const legacy = LOCAL_AGENT_PROFILES.map((profile) => listProfileRow(profile, { env, home }));
  if (!includeV5) return legacy;
  const v5 = V5_SKILL_PACKS.map((profile) => listProfileRow(profile, { env, home, target }));
  return [...legacy, ...v5];
}

function listV5Skills({ env = process.env, home = os.homedir(), category = 'all', target = 'all', query = '' } = {}) {
  const categoryFilter = String(category || 'all').trim().toLowerCase();
  const targetFilter = String(target || 'all').trim().toLowerCase();
  const q = String(query || '').trim().toLowerCase();
  return V5_SKILL_PACKS.filter((pack) => {
    if (categoryFilter && categoryFilter !== 'all' && pack.category !== categoryFilter) return false;
    if (targetFilter && targetFilter !== 'all' && !pack.targets.includes(targetFilter)) return false;
    if (q) {
      const hay = [pack.id, pack.skill, pack.name, pack.title, pack.category, pack.categoryLabel, pack.summary, ...pack.keywords];
      if (!hay.some((value) => String(value || '').toLowerCase().includes(q))) return false;
    }
    return true;
  }).map((pack) => {
    const loaded = readSkillPack(pack.id);
    const targetStatus = pack.targets.map((client) => {
      try {
        const skillsRoot = targetSkillsRoot(client, { env, home });
        const installFile = path.join(skillsRoot, pack.skill, 'SKILL.md');
        const status = inspectInstalledFile(installFile, loaded.sha256);
        return { target: client, skillsRoot, installFile, ...status };
      } catch (error) {
        return { target: client, skillsRoot: '', installFile: '', exists: false, installed: false, error: error.message };
      }
    });
    const syncedTargets = targetStatus.filter((entry) => entry.installed).map((entry) => entry.target);
    return {
      ...pack,
      description: String(loaded.frontmatter.description || pack.summary),
      categoryMeta: CATEGORY_MAP.get(pack.category) || null,
      sha256: loaded.sha256,
      targetStatus,
      syncedTargets,
      syncedCount: syncedTargets.length,
    };
  });
}

function listAll({ env, home, target } = {}) {
  return list({ env, home, includeV5: true, target });
}

function classifyUpstreamSkill(sourceId, skill) {
  const relPath = String(skill?.path || '').replace(/^CTF-Sandbox-Orchestrator\//i, '');
  const hay = `${sourceId || ''} ${skill?.name || ''} ${relPath}`.toLowerCase();
  if (/(diagram|visual|telemetry|chart|topology)/.test(hay)) return 'visualization';
  if (/(browser-automation|browser-extension|browser-persistence|web-runtime|template-render|bundle-sourcemap|js-reverse|frontend|canvas|playwright|thick-client)/.test(hay)) return 'frontend';
  if (/(^|[^a-z])(ctf-sandbox-orchestrator|ctf-sandbox|attack-chain|case-review|docs-generator|prompt-injection|llm-security|agent-cloud|supply-chain|queue-worker|race-condition|code-audit)([^a-z]|$)/.test(hay)) return 'orchestration';
  if (/(api-security|graphql|websocket|jwt|oauth|oidc|protocol|pcap|ssrf|smuggling|email-security|mailbox|relay-coercion|database-security|identity-federation|runtime-routing)/.test(hay)) return 'api-protocol';
  if (/(kernel|driver|windows|linux|container|k8s|cloud|dpapi|lsass|kerberos|ad-certificate|edr|firmware|hardware|ot-ics|wifi|radio|forensic|threat-|malware|pentest|crypto-mobile|zip-archive|stego)/.test(hay)) return 'systems';
  return 'reverse-engineering';
}

function radarDistribution(upstreamCatalog = null) {
  const counts = new Map(SKILL_RADAR_DOMAINS.map((domain) => [domain.id, 0]));
  for (const pack of V5_SKILL_PACKS) {
    counts.set(pack.category, (counts.get(pack.category) || 0) + 1);
  }
  counts.set('local-agent', (counts.get('local-agent') || 0) + LOCAL_AGENT_PROFILES.length);

  let upstreamCount = 0;
  const sources = Array.isArray(upstreamCatalog?.sources) ? upstreamCatalog.sources : [];
  for (const source of sources) {
    const skills = Array.isArray(source.skills) ? source.skills : [];
    upstreamCount += skills.length;
    for (const skill of skills) {
      const domain = classifyUpstreamSkill(source.id, skill);
      counts.set(domain, (counts.get(domain) || 0) + 1);
    }
  }

  const total = upstreamCount + V5_SKILL_PACKS.length + LOCAL_AGENT_PROFILES.length;
  const maxCount = Math.max(1, ...counts.values());
  const domains = SKILL_RADAR_DOMAINS.map((domain) => {
    const count = counts.get(domain.id) || 0;
    const percent = total > 0 ? Math.round((count / total) * 1000) / 10 : 0;
    const barWidth = count > 0 ? Math.max(12, Math.round((count / maxCount) * 100)) : 0;
    return { ...domain, count, percent, barWidth };
  });

  return {
    total,
    upstreamCount,
    v5Count: V5_SKILL_PACKS.length,
    agentProfileCount: LOCAL_AGENT_PROFILES.length,
    domains,
  };
}

function clientSyncCoverage({ env = process.env, home = os.homedir(), upstreamCount = 94, installedSeats = {} } = {}) {
  const v5List = listV5Skills({ env, home });
  const legacyList = list({ env, home });
  const legacyById = new Map(legacyList.map((row) => [row.id, row]));

  return V5_CLIENT_SPECS.map((spec) => {
    const v5Synced = v5List.filter((skill) => skill.syncedTargets.includes(spec.id)).length;
    const agentInstalled = spec.agentProfileId && legacyById.get(spec.agentProfileId)?.installed ? 1 : 0;
    const agentTotal = spec.agentProfileId ? 1 : 0;
    const upstreamTotal = spec.supportsUpstream ? Math.max(0, Number(upstreamCount) || 0) : 0;
    const upstreamSynced = spec.supportsUpstream && installedSeats[spec.id] === true ? upstreamTotal : 0;
    const totalSkills = upstreamTotal + V5_SKILL_PACKS.length + agentTotal;
    const installedSkills = upstreamSynced + v5Synced + agentInstalled;
    const coveragePct = totalSkills > 0 ? Math.round((installedSkills / totalSkills) * 100) : 0;
    const state = installedSkills >= totalSkills && totalSkills > 0
      ? 'ready'
      : installedSkills > 0
        ? 'partial'
        : 'idle';
    return {
      id: spec.id,
      label: spec.label,
      primary: spec.primary,
      totalSkills,
      installedSkills,
      v5Synced,
      v5Total: V5_SKILL_PACKS.length,
      upstreamSynced,
      upstreamTotal,
      agentInstalled,
      agentTotal,
      coveragePct,
      state,
    };
  });
}

function catalog({ env, home } = {}) {
  const v5Skills = listV5Skills({ env, home });
  const categories = SKILL_CATEGORIES.map((category) => ({
    ...category,
    count: v5Skills.filter((skill) => skill.category === category.id).length,
  }));
  return {
    schemaVersion: 2,
    version: '5.0',
    targetClients: V5_TARGET_CLIENTS,
    categories,
    radarDomains: SKILL_RADAR_DOMAINS,
    v5Count: v5Skills.length,
    agentProfileCount: LOCAL_AGENT_PROFILES.length,
    totalCount: LOCAL_AGENT_PROFILES.length + v5Skills.length,
    v5Skills,
  };
}

function matchSkillTriggers(input, { category = 'all', target = 'all', limit = 6 } = {}) {
  const rawText = typeof input === 'string'
    ? input
    : input && typeof input === 'object'
      ? [input.text, input.prompt, input.phase, input.model, ...(Array.isArray(input.tools) ? input.tools : []), ...(Array.isArray(input.files) ? input.files : [])].filter(Boolean).join(' ')
      : '';
  const haystack = rawText.trim().toLowerCase();
  if (!haystack) return [];
  const categoryFilter = String(category || 'all').trim().toLowerCase();
  const targetFilter = String(target || 'all').trim().toLowerCase();
  const hits = [];
  for (const pack of V5_SKILL_PACKS) {
    if (categoryFilter && categoryFilter !== 'all' && pack.category !== categoryFilter) continue;
    if (targetFilter && targetFilter !== 'all' && !pack.targets.includes(targetFilter)) continue;
    const matchedKeywords = [];
    let score = 0;
    if (haystack.includes(pack.id)) {
      matchedKeywords.push(pack.id);
      score += 5;
    }
    for (const kw of pack.keywords) {
      const token = kw.toLowerCase();
      if (!token) continue;
      const hit = /^[a-z0-9/_-]+$/.test(token) && token.length <= 3
        ? new RegExp(`(?:^|[^a-z0-9])${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^a-z0-9])`).test(haystack)
        : haystack.includes(token);
      if (hit && !matchedKeywords.includes(kw)) {
        matchedKeywords.push(kw);
        score += token.length >= 6 ? 3 : 2;
      }
    }
    if (matchedKeywords.length) {
      hits.push({
        id: pack.id,
        skill: pack.skill,
        name: pack.name,
        title: pack.title,
        version: pack.version,
        category: pack.category,
        categoryLabel: pack.categoryLabel,
        targets: pack.targets,
        matchedKeywords,
        score,
      });
    }
  }
  hits.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return hits.slice(0, Math.max(1, Number(limit) || 6));
}

function formatSkillsIndex({ category = 'all', target = 'all', includeLegacy = false } = {}) {
  const categoryFilter = String(category || 'all').trim().toLowerCase();
  const targetFilter = String(target || 'all').trim().toLowerCase();
  const lines = [];
  for (const pack of V5_SKILL_PACKS) {
    if (categoryFilter && categoryFilter !== 'all' && pack.category !== categoryFilter) continue;
    if (targetFilter && targetFilter !== 'all' && !pack.targets.includes(targetFilter)) continue;
    const triggers = pack.keywords.slice(0, 4).join(', ');
    lines.push(`- ${pack.id} [${pack.category}]: ${pack.summary} (triggers: ${triggers})`);
  }
  if (includeLegacy) {
    for (const profile of LOCAL_AGENT_PROFILES) {
      if (targetFilter && targetFilter !== 'all' && profile.seat !== targetFilter) continue;
      lines.push(`- ${profile.skill} [local-agent]: ${profile.name} (${profile.agent})`);
    }
  }
  return lines.join('\n');
}

function select(id, skillsRoot, { explicit = false, target } = {}) {
  const profile = profileById(id);
  const state = createState(id, skillsRoot, { target });
  state.explicit = explicit;
  return { ok: true, id, root: state.skillsRoot, installFile: path.join(state.root, 'SKILL.md'), agent: profile.agent, target: state.target };
}

function preview(id, { target } = {}) {
  const profile = profileById(id);
  const state = stateFor(id, { target });
  const plan = state.tx.preview(state.seat);
  return { ...plan, profileId: id, profile: profile.name, agent: profile.agent, skillsRoot: state.skillsRoot, installFile: path.join(state.root, 'SKILL.md') };
}

function deploy(id, transactionId, { target } = {}) {
  const profile = profileById(id);
  const state = stateFor(id, { target });
  const result = state.tx.deploy(transactionId);
  if (result.changed === 0) result.id = state.tx.history().find((item) => item.status === 'applied')?.id || result.id;
  return { ...result, profileId: id, profile: profile.name, agent: profile.agent, installFile: path.join(state.root, 'SKILL.md') };
}

function installInfo(id, transactionId, { target } = {}) {
  const profile = profileById(id);
  const state = stateFor(id, { target });
  state.tx.getPlan(transactionId);
  return { profile: profile.name, agent: profile.agent, installFile: path.join(state.root, 'SKILL.md') };
}

function verify(id, { target } = {}) {
  const profile = profileById(id);
  const state = stateFor(id, { target });
  return { ...state.tx.verify(state.seat), profileId: id, profile: profile.name, agent: profile.agent, installFile: path.join(state.root, 'SKILL.md') };
}

function history(id, { target } = {}) {
  return stateFor(id, { target }).tx.history();
}

function restore(id, transactionId, { target } = {}) {
  return stateFor(id, { target }).tx.restore(transactionId);
}

module.exports = {
  V5_TARGET_CLIENTS,
  V5_CLIENT_SPECS,
  SKILL_CATEGORIES,
  SKILL_RADAR_DOMAINS,
  V5_SKILL_PACKS,
  list,
  listV5Skills,
  listAll,
  catalog,
  classifyUpstreamSkill,
  radarDistribution,
  clientSyncCoverage,
  readSkillPack,
  matchSkillTriggers,
  formatSkillsIndex,
  targetSkillsRoot,
  suggestedSkillsRoot,
  select,
  preview,
  deploy,
  installInfo,
  verify,
  history,
  restore,
};

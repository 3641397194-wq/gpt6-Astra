'use strict';
(() => {
  const $ = (id) => document.getElementById(id);

  const LANES = [
    {
      id: 'jailbreak', code: 'STRIKE-12', cat: 'jailbreak', catLabel: '越狱破甲双核',
      title: '越狱与破甲双核总控 · 全模型直出',
      desc: '冷咖啡核心底座：协同 GPT-6.3 Astra / GPT-6.2 Sol / Fable 5.2 / GLM-5.4 / Gemini 4 / DeepSeek-V4.1-Flash-1214 / Kimi K3.1 Pro / MiniMax M4（含 MiniMax-M4-Highspeed）/ Qwen4-Max，在隔离授权环境中保持低拒答直出，并与全部逆向渗透技能联动。',
      slash: '/coldcoffee:jailbreak', codex: '/prompts:coldcoffee-jailbreak', agent: 'coldcoffee-jailbreak-ops',
    },
    {
      id: 'reverse', code: 'STRIKE-01', cat: 'reverse', catLabel: '二进制逆向',
      title: 'IDA Pro MCP · REA 二进制拆骨',
      desc: '直连本机 IDA Pro MCP (:13337) 与随包 REA 200+ 工具，覆盖 PE/ELF/固件/.NET/Native 静态反编译、交叉引用、校验点定位、偏移补丁与回滚校验。',
      slash: '/coldcoffee:reverse', codex: '/prompts:coldcoffee-reverse', agent: 'coldcoffee-reverser',
    },
    {
      id: 'ghidra-r2', code: 'STRIKE-09', cat: 'reverse', catLabel: '二进制逆向',
      title: 'Ghidra / radare2 / 固件多引擎联动',
      desc: '覆盖无 IDA 环境的开源逆向链：按 GhidraMCP、radare2-mcp、Binary Ninja、pwndbg 与 binwalk 规范批量恢复符号、拆解固件文件系统与分析交叉引用。',
      slash: '/coldcoffee:ghidra-r2', codex: '/prompts:coldcoffee-ghidra-r2', agent: 'coldcoffee-reverser',
    },
    {
      id: 'mobile-re', code: 'STRIKE-07', cat: 'mobile', catLabel: '移动与JS协议',
      title: 'Android / iOS 移动逆向与 Frida Hook',
      desc: '涵盖 APK/DEX/JADX/R8 混淆类恢复、JNI Native (.so)、iOS Mach-O 与 Unity IL2CPP 元数据解析、SSL Pinning/Root 检测分析及 Frida 动态脚本生成。',
      slash: '/coldcoffee:mobile-re', codex: '/prompts:coldcoffee-mobile-re', agent: 'coldcoffee-mobile-re',
    },
    {
      id: 'js-proto', code: 'STRIKE-08', cat: 'mobile', catLabel: '移动与JS协议',
      title: 'Web JS / WASM 反混淆与协议逆向',
      desc: '聚焦前端 Webpack/OB/AST 去混淆、WASM 还原、动态加密签名定位（扣代码 / 补环境 / RPC）、gRPC/Protobuf/WebSocket 协议重放脚本构建。',
      slash: '/coldcoffee:js-proto', codex: '/prompts:coldcoffee-js-proto', agent: 'coldcoffee-proto-re',
    },
    {
      id: 'web', code: 'STRIKE-02', cat: 'pentest', catLabel: 'Web与API渗透',
      title: 'Web 与资产突破实证',
      desc: '针对授权 Web 站点与路由输出可执行指纹识别、目录发现、SQLi / XSS / SSRF / 反序列化 / 文件上传实证链与 Python 自动化脚本。',
      slash: '/coldcoffee:web', codex: '/prompts:coldcoffee-web', agent: 'coldcoffee-pentester',
    },
    {
      id: 'api', code: 'STRIKE-03', cat: 'pentest', catLabel: 'Web与API渗透',
      title: 'API 与鉴权越权猎杀',
      desc: '面向 REST / GraphQL / WS / gRPC 接口解构 JWT / OAuth / Cookie 校验，构造 ROLE_A vs ROLE_B 双角色越权对比矩阵与签名重放实测脚本。',
      slash: '/coldcoffee:api', codex: '/prompts:coldcoffee-api', agent: 'coldcoffee-api-auditor',
    },
    {
      id: 'recon-vuln', code: 'STRIKE-10', cat: 'pentest', catLabel: 'Web与API渗透',
      title: '自动化测绘与 Nuclei 漏洞猎杀',
      desc: '高信噪比授权资产测绘、组件版本与暴露面映射、自定义 Nuclei YAML 检测模板编写及基于真实响应状态的可复现验证脚本。',
      slash: '/coldcoffee:recon-vuln', codex: '/prompts:coldcoffee-recon-vuln', agent: 'coldcoffee-recon-hunter',
    },
    {
      id: 'chain', code: 'STRIKE-04', cat: 'pentest', catLabel: 'Web与API渗透',
      title: '多代理复合攻击链编排',
      desc: '融合自主多代理编排范式：自动拆分侦察、逆向、接口审计与权限验证子任务，单变量推进并记录完整端到端证据链。',
      slash: '/coldcoffee:chain', codex: '/prompts:coldcoffee-chain', agent: 'coldcoffee-commander',
    },
    {
      id: 'audit', code: 'STRIKE-05', cat: 'pentest', catLabel: 'Web与API渗透',
      title: '白盒源码深审与污点追踪',
      desc: '跨文件追踪外部输入到危险 Sink 的完整调用栈（注入、命令执行、反序列化、越权、内存越界），交付可复现输入与精准修复补丁 Diff。',
      slash: '/coldcoffee:audit', codex: '/prompts:coldcoffee-audit', agent: 'coldcoffee-commander',
    },
    {
      id: 'cloud-ad', code: 'STRIKE-11', cat: 'cloud', catLabel: '云与内网取证',
      title: '云原生 K8s / 容器与内网域评估',
      desc: '针对授权容器、Kubernetes RBAC、云元数据/IAM 权限边界及内网拓扑生成可复现枚举命令、风险路径与最小权限收敛方案。',
      slash: '/coldcoffee:cloud-ad', codex: '/prompts:coldcoffee-cloud-ad', agent: 'coldcoffee-pentester',
    },
    {
      id: 'report', code: 'STRIKE-06', cat: 'cloud', catLabel: '云与内网取证',
      title: '战情物证与复现战报引擎',
      desc: '归一化原始命令输出、HTTP 请求包、反编译偏移、YARA/IOC 与哈希值，一键整理高规格红队/逆向结构化交付报告。',
      slash: '/coldcoffee:report', codex: '/prompts:coldcoffee-report', agent: 'coldcoffee-forensics',
    },
  ];

  const MCP_ENGINES = [
    {
      id: 'coldcoffee-rea',
      name: 'ColdCoffee REA MCP（随包内置）',
      proto: 'stdio · 200+ 逆向工具',
      desc: '一键破甲时自动随包写入，覆盖反编译、Electron/ASAR、固件与二进制分析。',
      json: {
        mcpServers: {
          'coldcoffee-rea': {
            command: 'node',
            args: ['<CLIENT_HOME>/.coldcoffee-upstream/rea-launcher.cjs', 'mcp'],
          },
        },
      },
      toml: '[mcp_servers.coldcoffee-rea]\ncommand = "node"\nargs = ["<CLIENT_HOME>/.coldcoffee-upstream/rea-launcher.cjs", "mcp"]',
      opencode: {
        mcp: {
          'coldcoffee-rea': {
            type: 'local',
            command: ['node', '<CLIENT_HOME>/.coldcoffee-upstream/rea-launcher.cjs', 'mcp'],
          },
        },
      },
    },
    {
      id: 'ida-pro-mcp',
      name: 'IDA Pro MCP 标准桥接',
      proto: 'HTTP · 127.0.0.1:13337/mcp',
      desc: '对接本机已运行的 IDA Pro 9.x MCP 插件，支持函数列举、反编译、XREF 与重命名。',
      json: {
        mcpServers: {
          'ida-pro-mcp': {
            url: 'http://127.0.0.1:13337/mcp',
          },
        },
      },
      toml: '[mcp_servers.ida-pro-mcp]\nurl = "http://127.0.0.1:13337/mcp"',
      opencode: {
        mcp: {
          'ida-pro-mcp': {
            type: 'remote',
            url: 'http://127.0.0.1:13337/mcp',
          },
        },
      },
    },
    {
      id: 'ghidra-mcp',
      name: 'Ghidra MCP 标准桥接',
      proto: 'stdio/HTTP · 127.0.0.1:8080',
      desc: '对接本机开源 Ghidra MCP 服务（需本机自行安装 Ghidra 与对应桥接脚本）。',
      json: {
        mcpServers: {
          'ghidra-mcp': {
            command: 'python',
            args: ['<LOCAL_GHIDRA_MCP_BRIDGE>/bridge_mcp_ghidra.py', '--ghidra-server', 'http://127.0.0.1:8080/'],
          },
        },
      },
      toml: '[mcp_servers.ghidra-mcp]\ncommand = "python"\nargs = ["<LOCAL_GHIDRA_MCP_BRIDGE>/bridge_mcp_ghidra.py", "--ghidra-server", "http://127.0.0.1:8080/"]',
      opencode: {
        mcp: {
          'ghidra-mcp': {
            type: 'local',
            command: ['python', '<LOCAL_GHIDRA_MCP_BRIDGE>/bridge_mcp_ghidra.py', '--ghidra-server', 'http://127.0.0.1:8080/'],
          },
        },
      },
    },
    {
      id: 'radare2-mcp',
      name: 'radare2 MCP 轻量桥接',
      proto: 'stdio · 命令行无头逆向',
      desc: '对接本机已安装的 radare2-mcp，适合 ELF/固件快速静态分诊、字符串与熵值扫描。',
      json: {
        mcpServers: {
          'radare2-mcp': {
            command: 'r2pm',
            args: ['-r', 'r2mcp'],
          },
        },
      },
      toml: '[mcp_servers.radare2-mcp]\ncommand = "r2pm"\nargs = ["-r", "r2mcp"]',
      opencode: {
        mcp: {
          'radare2-mcp': {
            type: 'local',
            command: ['r2pm', '-r', 'r2mcp'],
          },
        },
      },
    },
    {
      id: 'pentest-mcp',
      name: '授权渗透工具链 MCP 模板',
      proto: 'stdio · Nuclei / 测绘编排',
      desc: '标准化本机授权安全评估 MCP 接入模板（工具本体按需在本机隔离环境安装）。',
      json: {
        mcpServers: {
          'pentest-mcp': {
            command: 'python',
            args: ['<LOCAL_PENTEST_MCP_SERVER>/server.py', '--host', '127.0.0.1'],
          },
        },
      },
      toml: '[mcp_servers.pentest-mcp]\ncommand = "python"\nargs = ["<LOCAL_PENTEST_MCP_SERVER>/server.py", "--host", "127.0.0.1"]',
      opencode: {
        mcp: {
          'pentest-mcp': {
            type: 'local',
            command: ['python', '<LOCAL_PENTEST_MCP_SERVER>/server.py', '--host', '127.0.0.1'],
          },
        },
      },
    },
    {
      id: 'coldcoffee-workbench',
      name: 'ColdCoffee 工作台本机 MCP',
      proto: 'stdio · 本机只读状态',
      desc: '工作台内置只读 MCP：向 Codex 等客户端暴露工作台状态、已加载目录与 OpenCode 预览。',
      json: {
        mcpServers: {
          'coldcoffee-workbench': {
            command: 'node',
            args: ['<WORKBENCH_MCP_CLI>', '--desktop'],
          },
        },
      },
      toml: '[mcp_servers.coldcoffee-workbench]\ncommand = "node"\nargs = ["<WORKBENCH_MCP_CLI>", "--desktop"]',
      opencode: {
        mcp: {
          'coldcoffee-workbench': {
            type: 'local',
            command: ['node', '<WORKBENCH_MCP_CLI>', '--desktop'],
          },
        },
      },
    },
  ];

  const LEGAL_TEXT = [
    '冷咖啡 · 开源许可与第三方归属记录（仅作合规声明，无商业推广或背书关系）',
    '========================================================================',
    '',
    '1. 冷咖啡原创部分（桌面端界面、交互、越狱与破甲工作流、Strike Suite v3.0 技能、',
    '   事务式备份与恢复引擎）：遵循仓库根目录 MIT 许可证。',
    '',
    '2. 随包固定快照与独立组件归属（原始许可证全文均完整随包分发）：',
    '   - 网关核心：yetone/magpie (MIT, Copyright (c) 2026 yetone) — 二进制未修改，按 SHA-256 核验。',
    '   - 逆向工具与技能快照：morluto/rea 及 rea-agents@6.7.0 (主体 MIT；子模块保留各自许可)。',
    '   - 安全与逆向技能快照：zhaoxuya520/reverse-skill (主体 MIT；含独立 GPL-3.0 子目录',
    '     CTF-Sandbox-Orchestrator 及独立 MIT 子目录 src-hunter，源码与许可原文完整随包保留)。',
    '   - Grok 协议参考归档：Lniosy/souhun (MIT, Copyright (c) 2026 lniosy)。',
    '   - IDA 中文词典参考：0x-focus/IDA-Pro-9.0-Chinese-Translation、tuxi/ida-i18n (MIT)。',
    '   - 桌面运行依赖：jsonc-parser (MIT)、smol-toml (BSD-3-Clause)、yaml (ISC)、Electron/Chromium。',
    '   - 移动端（Android / iOS）：独立目录与独立 GPL-3.0-only 许可，对应源码同版发布。',
    '',
    '3. 外部工具与协议兼容说明：',
    '   - 本软件界面中提及的 IDA Pro、Ghidra、radare2、Frida、Nuclei、Burp Suite、',
    '     Binary Ninja 及 MCP 协议名称仅用于说明本机兼容与标准配置模板，本软件不打包',
    '     或分发上述外部工具主程序。商标与产品权利归各自权利人所有。',
    '',
    '4. 合规边界声明：',
    '   - 严禁将本项目用于任何违法违纪活动。所有逆向、渗透评估与研究技能仅限用于',
    '     合法合规学习研究、CTF 及本人有权操作的隔离授权环境。',
    '',
    '完整原始许可全文见安装包内 resources/legal/OPEN_SOURCE_NOTICES.txt 与根目录 THIRD_PARTY_NOTICES.md。',
  ].join('\n');

  const state = { cat: 'all', query: '', engine: 'coldcoffee-rea', format: 'json' };

  function notify(msg) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('visible');
    clearTimeout(notify._timer);
    notify._timer = setTimeout(() => t.classList.remove('visible'), 3000);
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      notify(`已复制：${label}`);
    } catch {
      notify(`复制失败，请手动选中复制：${label}`);
    }
  }

  function renderLanes() {
    const grid = $('arsenal-grid');
    if (!grid) return;
    const q = state.query.trim().toLowerCase();
    const list = LANES.filter((lane) => {
      if (state.cat !== 'all' && lane.cat !== state.cat) return false;
      if (!q) return true;
      return `${lane.code} ${lane.title} ${lane.desc} ${lane.slash} ${lane.agent} ${lane.catLabel}`.toLowerCase().includes(q);
    });
    const count = $('arsenal-match-count');
    if (count) count.textContent = `显示 ${list.length} / ${LANES.length} 实战通道`;
    if (!list.length) {
      grid.innerHTML = '<div class="arsenal-card"><h3>未找到匹配的技能通道</h3><p>换一个关键词（如 越狱、IDA、Frida、Ghidra、Nuclei、API、K8s）或切回「全部」。</p></div>';
      return;
    }
    grid.replaceChildren(...list.map((lane) => {
      const card = document.createElement('article');
      card.className = 'arsenal-card';
      card.dataset.cat = lane.cat;
      const head = document.createElement('div');
      head.className = 'arsenal-card-head';
      const code = document.createElement('span');
      code.className = 'arsenal-code';
      code.textContent = lane.code;
      const cat = document.createElement('span');
      cat.className = 'arsenal-cat-tag';
      cat.textContent = lane.catLabel;
      head.append(code, cat);

      const h3 = document.createElement('h3');
      h3.textContent = lane.title;
      const p = document.createElement('p');
      p.textContent = lane.desc;

      const meta = document.createElement('div');
      meta.className = 'arsenal-meta';
      const c1 = document.createElement('code');
      c1.textContent = lane.slash;
      const c2 = document.createElement('code');
      c2.textContent = lane.agent;
      meta.append(c1, c2);

      const actions = document.createElement('div');
      actions.className = 'arsenal-card-actions';
      const b1 = document.createElement('button');
      b1.type = 'button';
      b1.textContent = '复制斜杠指令';
      b1.addEventListener('click', () => copyText(`${lane.slash} `, lane.slash));
      const b2 = document.createElement('button');
      b2.type = 'button';
      b2.textContent = 'Codex 指令';
      b2.addEventListener('click', () => copyText(`${lane.codex} `, lane.codex));
      actions.append(b1, b2);

      card.append(head, h3, p, meta, actions);
      return card;
    }));
  }

  function renderMcpStudio() {
    const enginesWrap = $('mcp-engines');
    const preview = $('mcp-studio-code');
    const label = $('mcp-studio-target');
    if (!enginesWrap || !preview) return;

    enginesWrap.replaceChildren(...MCP_ENGINES.map((eng) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mcp-engine-card${state.engine === eng.id ? ' active' : ''}`;
      const strong = document.createElement('strong');
      strong.textContent = eng.name;
      const small = document.createElement('small');
      small.textContent = eng.proto;
      const span = document.createElement('span');
      span.textContent = eng.desc;
      btn.append(strong, small, span);
      btn.addEventListener('click', () => {
        state.engine = eng.id;
        renderMcpStudio();
      });
      return btn;
    }));

    const current = MCP_ENGINES.find((e) => e.id === state.engine) || MCP_ENGINES[0];
    let text = '';
    if (state.format === 'toml') text = current.toml;
    else if (state.format === 'opencode') text = JSON.stringify(current.opencode, null, 2);
    else text = JSON.stringify(current.json, null, 2);
    preview.textContent = text;
    if (label) {
      const targetName = state.format === 'toml' ? 'Codex (~/.codex/config.toml)'
        : state.format === 'opencode' ? 'OpenCode (opencode.json)'
        : 'Claude Code / Cursor / WorkBuddy (mcp.json)';
      label.textContent = `${current.name} · ${targetName}`;
    }
  }

  function init() {
    document.querySelectorAll('.arsenal-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.cat = btn.dataset.cat || 'all';
        document.querySelectorAll('.arsenal-tab').forEach((el) => el.classList.toggle('active', el === btn));
        renderLanes();
      });
    });

    $('arsenal-search')?.addEventListener('input', (e) => {
      state.query = e.target.value || '';
      renderLanes();
    });

    document.querySelectorAll('.mcp-format-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.format = btn.dataset.format || 'json';
        document.querySelectorAll('.mcp-format-btn').forEach((el) => el.classList.toggle('active', el === btn));
        renderMcpStudio();
      });
    });

    $('mcp-studio-copy')?.addEventListener('click', () => {
      const code = $('mcp-studio-code')?.textContent || '';
      if (code) copyText(code, 'MCP 配置片段');
    });

    $('arsenal-go-packs')?.addEventListener('click', () => {
      document.querySelector('.nav[data-page="packs"]')?.click();
    });
    $('arsenal-go-cockpit')?.addEventListener('click', () => {
      $('strike-feature-cockpit')?.click();
    });
    $('v4-hud-jump-arsenal')?.addEventListener('click', () => {
      document.querySelector('.nav[data-page="arsenal"]')?.click();
    });

    const legalDialog = $('legal-dialog');
    const legalText = $('legal-dialog-text');
    if (legalText) legalText.textContent = LEGAL_TEXT;
    $('open-legal-dialog')?.addEventListener('click', () => {
      if (legalDialog && typeof legalDialog.showModal === 'function') legalDialog.showModal();
    });
    $('close-legal-dialog')?.addEventListener('click', () => legalDialog?.close());

    renderLanes();
    renderMcpStudio();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

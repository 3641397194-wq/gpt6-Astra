"""Render both Neon Obsidian v5.0 repository portals from README.md, leaving the source untouched."""

import argparse
from collections import Counter
from html import escape
from html.parser import HTMLParser
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
REPOSITORY = "https://github.com/3641397194-wq/gpt6-Astra"
# electron-builder expands Linux x64 to x86_64 for AppImage and amd64 for DEB.
INSTALLERS = (
    ("win", "x64", "exe"),
    ("mac", "arm64", "dmg"),
    ("mac", "arm64", "zip"),
    ("mac", "x64", "dmg"),
    ("mac", "x64", "zip"),
    ("linux", "x86_64", "AppImage"),
    ("linux", "amd64", "deb"),
)
MOBILE_ASSETS = (
    "ColdCoffee-Mobile-Android-{version}.apk",
    "ColdCoffee-Mobile-Source-{version}.zip",
)
# iOS development attachments are published separately from the desktop/Android release.
IOS_DEVELOPMENT_ASSETS = (
    "ColdCoffee-iOS-Source-{version}.zip",
    "ColdCoffee-iOS-Unsigned-{version}.zip",
    "SHA256SUMS-iOS.txt",
)

CSS = '''
:root{
  --bg:#07060b;
  --surface:rgba(18,15,28,.84);
  --surface-strong:#120f1e;
  --surface-elevated:#171326;
  --border:rgba(168,85,247,.24);
  --border-strong:rgba(244,63,94,.46);
  --violet:#a855f7;
  --violet-glow:#c084fc;
  --crimson:#f43f5e;
  --crimson-deep:#e11d48;
  --cyan:#22d3ee;
  --emerald:#10b981;
  --text:#f8f7fc;
  --text-2:#a19bb8;
  --text-muted:#6b6482;
  --mono:"JetBrains Mono","SF Mono",Menlo,Consolas,"Liberation Mono",monospace;
  --sans:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;
}
*{box-sizing:border-box}
html{scroll-behavior:smooth;background:var(--bg)}
body{
  margin:0;
  color:var(--text);
  background:
    radial-gradient(980px 540px at 12% -10%,rgba(168,85,247,.18),transparent 58%),
    radial-gradient(840px 500px at 88% 2%,rgba(244,63,94,.14),transparent 58%),
    radial-gradient(640px 420px at 52% 24%,rgba(34,211,238,.07),transparent 62%),
    linear-gradient(rgba(168,85,247,.038) 1px,transparent 1px),
    linear-gradient(90deg,rgba(168,85,247,.038) 1px,transparent 1px),
    var(--bg);
  background-size:auto,auto,auto,44px 44px,44px 44px,auto;
  font:15.5px/1.78 var(--sans);
  -webkit-font-smoothing:antialiased;
  overflow-x:hidden;
}
a{color:#c084fc;text-decoration:none;text-underline-offset:4px;transition:color .18s ease}
a:hover{color:#fb7185;text-decoration:underline}
a:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid var(--cyan);outline-offset:3px;border-radius:6px}
.icon{width:16px;height:16px;flex-shrink:0;display:inline-block;vertical-align:-2px}

.appbar{
  background:rgba(9,7,15,.90);
  backdrop-filter:blur(18px);
  -webkit-backdrop-filter:blur(18px);
  color:var(--text);
  border-bottom:1px solid rgba(168,85,247,.22);
  box-shadow:0 1px 0 rgba(244,63,94,.16),0 10px 34px rgba(0,0,0,.45);
  padding:13px max(24px,calc((100vw - 1440px)/2));
  display:flex;justify-content:space-between;align-items:center;gap:18px;
  position:sticky;top:0;z-index:30;
}
.repo-name{font-size:17px;font-weight:750;letter-spacing:.015em;display:flex;align-items:center;gap:12px;min-width:0}
.repo-name img{width:38px;height:38px;object-fit:cover;border-radius:10px;border:1px solid rgba(168,85,247,.55);box-shadow:0 0 18px rgba(168,85,247,.25)}
.repo-name strong{color:#fff;white-space:nowrap;font-weight:800}
.model-name{white-space:nowrap}
.repo-models,.markdown-body h1{text-wrap:balance}
.repo-models{font-size:14px;color:var(--text-2);font-weight:600}
.repo-name .badge{
  font-family:var(--mono);font-size:11px;padding:3px 10px;border-radius:999px;
  background:linear-gradient(135deg,rgba(168,85,247,.22),rgba(244,63,94,.20));
  border:1px solid rgba(192,132,252,.42);color:#e9d5ff;font-weight:700;letter-spacing:.04em;white-space:nowrap;
}
.appbar-right{display:flex;align-items:center;gap:14px;flex-shrink:0}
.live-pill{
  display:inline-flex;align-items:center;gap:7px;padding:5px 11px;border-radius:999px;
  background:rgba(16,185,129,.10);border:1px solid rgba(16,185,129,.34);
  font-family:var(--mono);font-size:11px;font-weight:700;color:#6ee7b7;letter-spacing:.05em;white-space:nowrap;
}
.live-dot{
  width:7px;height:7px;border-radius:50%;background:var(--emerald);
  box-shadow:0 0 10px var(--emerald);animation:v5pulse 2s infinite;
}
@keyframes v5pulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(.82)}}
.preview-label{font-size:12.5px;color:var(--text-2);white-space:nowrap}

.repo-tabs{
  background:rgba(12,10,20,.92);
  padding:0 max(24px,calc((100vw - 1440px)/2));
  display:flex;gap:24px;border-bottom:1px solid rgba(168,85,247,.16);
  overflow-x:auto;white-space:nowrap;
}
.repo-tabs a{
  padding:12px 0;font-size:13.5px;color:var(--text-2);font-weight:600;
  border-bottom:2px solid transparent;transition:color .15s ease,border-color .15s ease;
}
.repo-tabs a:hover{color:#fff;text-decoration:none;border-bottom-color:rgba(168,85,247,.5)}
.repo-tabs .selected{color:#e9d5ff;border-bottom:2px solid var(--crimson);font-weight:750}

.container{max-width:1480px;padding:24px 32px 56px;margin:auto}

/* ===== v5.0 INTERACTIVE LIVE AI WORKBENCH TOPOLOGY HERO ===== */
.v5-hero{
  position:relative;
  border:1px solid rgba(168,85,247,.30);
  border-radius:22px;
  background:
    radial-gradient(640px 300px at 14% 0%,rgba(168,85,247,.16),transparent 65%),
    radial-gradient(560px 280px at 88% 4%,rgba(244,63,94,.14),transparent 65%),
    linear-gradient(165deg,rgba(20,16,32,.92) 0%,rgba(11,9,18,.95) 100%);
  backdrop-filter:blur(20px);
  -webkit-backdrop-filter:blur(20px);
  padding:22px 24px 20px;
  margin-bottom:22px;
  box-shadow:0 24px 68px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.06);
  overflow:hidden;
}
.v5-hero::before{
  content:"";position:absolute;inset:0 0 auto 0;height:2px;
  background:linear-gradient(90deg,transparent,var(--violet),var(--crimson),var(--cyan),transparent);
  opacity:.85;
}
.v5-hero-head{
  display:flex;justify-content:space-between;align-items:flex-start;gap:18px;flex-wrap:wrap;
  margin-bottom:16px;
}
.v5-hero-copy{min-width:0;max-width:740px}
.v5-eyebrow{
  display:inline-flex;align-items:center;gap:8px;
  font-family:var(--mono);font-size:11px;font-weight:700;letter-spacing:.12em;
  color:#e9d5ff;padding:4px 11px;border-radius:999px;
  background:rgba(168,85,247,.14);border:1px solid rgba(168,85,247,.34);
  margin-bottom:10px;
}
.v5-eyebrow span{color:var(--crimson)}
.v5-hero-title{
  margin:0 0 6px;font-size:clamp(22px,2.4vw,31px);line-height:1.22;font-weight:850;
  letter-spacing:-.02em;color:#fff;
}
.v5-hero-title em{
  font-style:normal;
  background:linear-gradient(95deg,#e9d5ff 0%,#c084fc 42%,#fb7185 82%,#22d3ee 100%);
  -webkit-background-clip:text;background-clip:text;color:transparent;
}
.v5-hero-sub{margin:0;font-size:13.8px;color:var(--text-2);line-height:1.6}
.v5-hero-controls{display:flex;flex-direction:column;align-items:flex-end;gap:10px;flex-shrink:0}
.v5-tabs{
  display:inline-flex;gap:6px;padding:4px;border-radius:12px;
  background:rgba(7,6,11,.78);border:1px solid rgba(168,85,247,.26);
  flex-wrap:wrap;
}
.v5-tab{
  appearance:none;border:1px solid transparent;background:transparent;color:var(--text-2);
  font-family:var(--mono);font-size:12px;font-weight:700;padding:7px 13px;border-radius:8px;
  cursor:pointer;transition:all .18s ease;display:inline-flex;align-items:center;gap:6px;
}
.v5-tab:hover{color:#fff;background:rgba(168,85,247,.12)}
.v5-tab.is-active{
  color:#fff;
  background:linear-gradient(135deg,rgba(168,85,247,.34),rgba(244,63,94,.28));
  border-color:rgba(192,132,252,.55);
  box-shadow:0 0 20px rgba(168,85,247,.25);
}
.v5-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.v5-btn{
  appearance:none;display:inline-flex;align-items:center;gap:6px;
  padding:7px 13px;border-radius:9px;font-size:12.5px;font-weight:700;
  cursor:pointer;border:1px solid rgba(168,85,247,.32);
  background:rgba(23,19,38,.88);color:var(--text);transition:all .16s ease;text-decoration:none;
}
.v5-btn:hover{border-color:var(--crimson);color:#fff;text-decoration:none;transform:translateY(-1px)}
.v5-btn.primary{
  background:linear-gradient(135deg,var(--violet),var(--crimson-deep));
  border-color:rgba(244,63,94,.55);color:#fff;
  box-shadow:0 8px 24px rgba(168,85,247,.28);
}
.v5-btn.primary:hover{filter:brightness(1.09)}
.v5-btn.cyan{
  background:rgba(34,211,238,.10);border-color:rgba(34,211,238,.38);color:#67e8f9;
}

.v5-codex-steps{
  display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px;
}
.v5-step{
  border:1px solid rgba(168,85,247,.24);border-radius:12px;
  background:rgba(13,10,22,.82);padding:10px 12px;min-width:0;
  position:relative;overflow:hidden;
}
.v5-step::before{
  content:"";position:absolute;inset:0 0 auto 0;height:2px;
  background:linear-gradient(90deg,var(--violet),var(--crimson));opacity:.75;
}
.v5-step-num{
  display:inline-block;font-family:var(--mono);font-size:10px;font-weight:800;
  letter-spacing:.08em;color:#67e8f9;background:rgba(34,211,238,.12);
  border:1px solid rgba(34,211,238,.32);border-radius:5px;padding:1px 6px;margin-bottom:5px;
}
.v5-step strong{display:block;font-size:13.2px;color:#fff;font-weight:800;line-height:1.35;margin-bottom:3px}
.v5-step span{display:block;font-size:11.8px;color:var(--text-2);line-height:1.45}
.v5-step code{font-family:var(--mono);font-size:11px;color:#e9d5ff;background:rgba(168,85,247,.16);padding:0 4px;border-radius:4px}

/* ===== EXCLUSIVE COLDCOFFEE RELAY VISUAL LINKAGE BAR ===== */
.v5-relay-link{
  border:1px solid rgba(244,63,94,.34);border-radius:14px;
  background:linear-gradient(105deg,rgba(24,14,40,.92) 0%,rgba(28,12,28,.90) 56%,rgba(11,17,28,.92) 100%);
  padding:11px 14px;margin-bottom:12px;
  display:flex;flex-direction:column;gap:9px;
  box-shadow:0 10px 28px rgba(0,0,0,.38),inset 0 1px 0 rgba(255,255,255,.05);
}
.v5-relay-head{
  display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;
  font-family:var(--mono);font-size:11px;
}
.v5-relay-id{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap}
.v5-relay-badge{
  display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:999px;
  background:linear-gradient(135deg,rgba(168,85,247,.26),rgba(244,63,94,.26));
  border:1px solid rgba(244,63,94,.52);color:#fff;font-weight:800;letter-spacing:.05em;
}
.v5-relay-metrics{display:inline-flex;align-items:center;gap:7px;flex-wrap:wrap}
.v5-relay-tiers{display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.v5-tier-btn{
  appearance:none;cursor:pointer;border:1px solid rgba(168,85,247,.28);
  background:rgba(9,7,16,.84);color:#d8d0ee;border-radius:9px;
  padding:6px 11px;font-family:var(--mono);font-size:11.2px;font-weight:700;
  display:inline-flex;align-items:center;gap:6px;transition:all .16s ease;
}
.v5-tier-btn:hover{border-color:rgba(244,63,94,.58);color:#fff;transform:translateY(-1px)}
.v5-tier-btn.is-active{
  color:#fff;border-color:rgba(244,63,94,.72);
  background:linear-gradient(135deg,rgba(168,85,247,.34),rgba(244,63,94,.30));
  box-shadow:0 0 18px rgba(168,85,247,.32);
}
.v5-tier-btn small{color:#67e8f9;font-size:10px;font-weight:800;font-variant-numeric:tabular-nums}
.v5-topo-stage{
  position:relative;
  border:1px solid rgba(168,85,247,.24);
  border-radius:16px;
  background:
    radial-gradient(460px 180px at 50% 50%,rgba(168,85,247,.10),transparent 72%),
    linear-gradient(180deg,rgba(10,8,17,.94) 0%,rgba(7,6,11,.98) 100%);
  padding:12px 14px 10px;
  overflow:hidden;
}
.v5-topo-bar{
  display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;
  padding-bottom:8px;margin-bottom:6px;border-bottom:1px solid rgba(168,85,247,.14);
  font-family:var(--mono);font-size:11.5px;color:var(--text-2);
}
.v5-topo-bar strong{color:var(--cyan)}
.v5-stage-badges{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.v5-pill{
  font-family:var(--mono);font-size:11px;font-weight:700;padding:2px 8px;border-radius:6px;
  border:1px solid rgba(168,85,247,.28);background:rgba(168,85,247,.12);color:#e9d5ff;
}
.v5-pill.crimson{border-color:rgba(244,63,94,.42);background:rgba(244,63,94,.14);color:#fda4af}
.v5-pill.cyan{border-color:rgba(34,211,238,.38);background:rgba(34,211,238,.12);color:#67e8f9}
.v5-pill.emerald{border-color:rgba(16,185,129,.38);background:rgba(16,185,129,.12);color:#6ee7b7}

.v5-topo-canvas-wrap{position:relative;width:100%;aspect-ratio:1080/236;min-height:140px}
.v5-topo-svg{display:block;width:100%;height:100%}
.v5-topo-canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}
.v5-node-card{transition:filter .25s ease}
.v5-node-card.is-hot rect.node-frame{stroke-width:2.2}

.v5-telemetry-grid{
  display:grid;
  grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr) minmax(0,1.35fr);
  gap:14px;margin-top:14px;
}
.v5-card{
  border:1px solid rgba(168,85,247,.22);
  border-radius:14px;
  background:rgba(15,12,24,.86);
  padding:13px 15px;
  min-width:0;
}
.v5-card-head{
  display:flex;justify-content:space-between;align-items:center;gap:8px;
  margin-bottom:9px;font-family:var(--mono);font-size:11px;font-weight:700;
  letter-spacing:.08em;color:var(--text-2);text-transform:uppercase;
}
.v5-card-head span.accent{color:var(--violet-glow)}
.v5-metrics-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-bottom:10px}
.v5-kpi{
  background:rgba(7,6,11,.65);border:1px solid rgba(168,85,247,.16);border-radius:9px;
  padding:7px 9px;min-width:0;
}
.v5-kpi small{display:block;font-family:var(--mono);font-size:10px;color:var(--text-muted);letter-spacing:.04em}
.v5-kpi strong{display:block;font-family:var(--mono);font-size:16px;font-weight:800;color:#fff;font-variant-numeric:tabular-nums;margin-top:1px}
.v5-kpi strong.cyan{color:var(--cyan)}
.v5-kpi strong.emerald{color:var(--emerald)}
.v5-kpi strong.crimson{color:#fb7185}
.v5-spark-wrap{height:58px;width:100%;border-radius:8px;background:rgba(7,6,11,.55);border:1px solid rgba(34,211,238,.14);overflow:hidden}
.v5-spark-svg{display:block;width:100%;height:100%}

.v5-skill-stack{display:flex;flex-direction:column;gap:8px}
.v5-skill-row{
  display:flex;justify-content:space-between;align-items:center;gap:10px;
  padding:7px 10px;border-radius:9px;
  background:rgba(7,6,11,.66);border:1px solid rgba(168,85,247,.18);
  font-size:12.5px;
}
.v5-skill-row code{font-family:var(--mono);font-size:11.8px;color:#e9d5ff;background:transparent;padding:0}
.v5-phase-bar{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin-top:4px}
.v5-phase{
  font-family:var(--mono);font-size:10px;font-weight:700;text-align:center;
  padding:4px 3px;border-radius:6px;background:rgba(7,6,11,.7);
  border:1px solid rgba(168,85,247,.16);color:var(--text-muted);transition:all .2s ease;
}
.v5-phase.is-now{
  color:#fff;border-color:rgba(34,211,238,.55);
  background:linear-gradient(135deg,rgba(168,85,247,.28),rgba(34,211,238,.20));
  box-shadow:0 0 12px rgba(34,211,238,.20);
}

.v5-log{
  font-family:var(--mono);font-size:11.5px;line-height:1.58;
  background:#090710;border:1px solid rgba(168,85,247,.18);border-radius:10px;
  padding:9px 11px;height:126px;overflow:hidden;display:flex;flex-direction:column;justify-content:flex-end;gap:4px;
}
.v5-log-line{display:flex;gap:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#d6d0e8}
.v5-log-ts{color:var(--text-muted);flex-shrink:0}
.v5-log-tag{font-weight:800;flex-shrink:0}
.v5-log-tag.gw{color:var(--cyan)}
.v5-log-tag.core{color:var(--crimson)}
.v5-log-tag.skill{color:var(--violet-glow)}
.v5-log-tag.tool{color:#fbbf24}
.v5-log-tag.stream{color:var(--emerald)}
.v5-log-msg{overflow:hidden;text-overflow:ellipsis}

/* ===== v5.0 OMNI-TELEMETRY STRIP (SKILLS / MCP / CONTEXT X-RAY / FILE OPS) ===== */
.v5-omni-grid{
  display:grid;
  grid-template-columns:repeat(4,minmax(0,1fr));
  gap:12px;margin-top:12px;
}
.v5-omni-card{
  border:1px solid rgba(168,85,247,.22);border-radius:14px;
  background:rgba(13,10,22,.88);padding:12px 13px;min-width:0;overflow:hidden;
}
.v5-omni-list{display:flex;flex-direction:column;gap:6px}
.v5-skill-chip{
  appearance:none;width:100%;text-align:left;cursor:pointer;
  display:flex;justify-content:space-between;align-items:center;gap:8px;
  padding:6px 9px;border-radius:8px;
  background:rgba(20,15,34,.86);border:1px solid rgba(168,85,247,.26);
  color:var(--text);font-family:var(--mono);font-size:11px;transition:all .16s ease;
}
.v5-skill-chip:hover,.v5-skill-chip.is-hit{
  border-color:rgba(244,63,94,.62);background:rgba(168,85,247,.18);
  box-shadow:0 0 14px rgba(168,85,247,.24);
}
.v5-skill-chip .sk-name{color:#e9d5ff;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.v5-skill-chip .sk-meta{display:inline-flex;align-items:center;gap:5px;flex-shrink:0;font-variant-numeric:tabular-nums}
.v5-skill-chip .sk-hits{color:#67e8f9;font-weight:800}
.v5-skill-chip .sk-st{padding:1px 5px;border-radius:4px;font-size:9.5px;font-weight:800;background:rgba(16,185,129,.16);color:#6ee7b7;border:1px solid rgba(16,185,129,.35)}
.v5-skill-chip .sk-st.run{background:rgba(244,63,94,.18);color:#fda4af;border-color:rgba(244,63,94,.45)}

.v5-mcp-row,.v5-file-row{
  display:flex;justify-content:space-between;align-items:center;gap:8px;
  padding:6px 8px;border-radius:8px;background:rgba(7,6,11,.68);
  border:1px solid rgba(168,85,247,.16);font-family:var(--mono);font-size:11px;min-width:0;
}
.v5-mcp-left,.v5-file-left{display:flex;align-items:center;gap:6px;min-width:0;overflow:hidden}
.v5-dot{width:6px;height:6px;border-radius:50%;background:var(--emerald);box-shadow:0 0 8px var(--emerald);flex-shrink:0}
.v5-dot.cyan{background:var(--cyan);box-shadow:0 0 8px var(--cyan)}
.v5-mcp-srv{color:#fff;font-weight:750;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.v5-mcp-meta{color:#a19bb8;font-size:10.5px;white-space:nowrap;flex-shrink:0;font-variant-numeric:tabular-nums}

.v5-xray-bar{display:block;width:100%;height:12px;border-radius:6px;overflow:hidden;background:#090710;border:1px solid rgba(168,85,247,.24);margin-bottom:8px}
.v5-xray-legend{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 8px;font-family:var(--mono);font-size:10.5px;color:#c9c1df;margin-bottom:8px}
.v5-xray-item{display:flex;align-items:center;gap:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.v5-sw{width:7px;height:7px;border-radius:2px;flex-shrink:0}
.v5-sw.sys{background:#a855f7}.v5-sw.sk{background:#f43f5e}.v5-sw.ws{background:#22d3ee}.v5-sw.rs{background:#fbbf24}.v5-sw.out{background:#10b981}
.v5-shield-strip{
  display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;
  padding:5px 8px;border-radius:7px;background:rgba(16,185,129,.10);border:1px solid rgba(16,185,129,.30);
  font-family:var(--mono);font-size:10.2px;font-weight:700;color:#6ee7b7;
}
.v5-shield-strip span.save{color:#fda4af}

.v5-op-tag{padding:1px 5px;border-radius:4px;font-size:9.5px;font-weight:800;flex-shrink:0}
.v5-op-tag.read{background:rgba(34,211,238,.16);color:#67e8f9;border:1px solid rgba(34,211,238,.36)}
.v5-op-tag.patch{background:rgba(168,85,247,.20);color:#e9d5ff;border:1px solid rgba(168,85,247,.42)}
.v5-op-tag.exec{background:rgba(244,63,94,.18);color:#fda4af;border:1px solid rgba(244,63,94,.42)}
.v5-op-tag.verify{background:rgba(16,185,129,.16);color:#6ee7b7;border:1px solid rgba(16,185,129,.36)}
.v5-file-path{color:#e5dff4;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.v5-file-diff{color:#6ee7b7;font-size:10.2px;font-weight:700;flex-shrink:0;white-space:nowrap;font-variant-numeric:tabular-nums}

/* ===== NOTICE STRIP ===== */
.notice{
  border:1px solid rgba(168,85,247,.32);
  border-left:4px solid var(--crimson);
  border-radius:16px;
  background:linear-gradient(105deg,rgba(26,16,38,.92) 0%,rgba(14,12,24,.92) 72%);
  padding:16px 22px;margin-bottom:24px;
  display:flex;justify-content:space-between;align-items:center;gap:20px;
  font-size:14.5px;color:#e5def5;box-shadow:0 12px 34px rgba(0,0,0,.38);
}
.notice strong{color:#fff}
.notice code{font-family:var(--mono);background:rgba(168,85,247,.16);border:1px solid rgba(168,85,247,.26);padding:2px 6px;border-radius:6px;color:#e9d5ff}
.notice-actions{display:flex;gap:10px;flex-shrink:0;flex-wrap:wrap}
.notice a{
  background:linear-gradient(135deg,var(--violet),var(--crimson-deep));
  color:#fff;border-radius:10px;padding:9px 16px;white-space:nowrap;
  font-weight:750;font-size:13.5px;box-shadow:0 6px 20px rgba(168,85,247,.28);
}
.notice a:hover{text-decoration:none;filter:brightness(1.08)}
.notice a.vip-cta{
  background:rgba(244,63,94,.14);border:1px solid rgba(244,63,94,.48);
  color:#fecdd3;box-shadow:0 6px 18px rgba(244,63,94,.16);
}

/* ===== MAIN REPO GRID & MARKDOWN CANVAS ===== */
.repo-grid{display:grid;grid-template-columns:minmax(0,1110px) 284px;gap:26px;align-items:start}
.readme{
  border:1px solid var(--border);border-radius:20px;
  background:linear-gradient(180deg,rgba(18,15,28,.92) 0%,rgba(12,10,19,.96) 100%);
  overflow:hidden;min-width:0;box-shadow:0 20px 58px rgba(0,0,0,.48);
}
.readme-tab{
  font-family:var(--mono);font-size:12.5px;padding:13px 28px;
  border-bottom:1px solid rgba(168,85,247,.20);font-weight:700;color:var(--text-2);
  background:rgba(23,19,38,.85);letter-spacing:.03em;display:flex;justify-content:space-between;align-items:center;gap:12px;
}
.markdown-body{padding:34px;font-size:15.5px;overflow-wrap:anywhere;color:#e7e2f4}
.markdown-body picture{display:block;max-width:100%}
.markdown-body img{max-width:100%;height:auto;vertical-align:middle;border-radius:12px;border:1px solid rgba(168,85,247,.20)}
.markdown-body>div[align="center"]>img:first-child{
  display:block;width:100%;border-radius:16px;
  border:1px solid rgba(168,85,247,.34);
  box-shadow:0 20px 56px rgba(0,0,0,.58);
}
.markdown-body h1{font-size:clamp(26px,3vw,38px);line-height:1.3;letter-spacing:-.025em;padding-bottom:10px;margin:22px 0 14px;color:#fff;font-weight:850}
.markdown-body h2{font-size:24px;line-height:1.4;border-bottom:1px solid rgba(168,85,247,.24);padding-bottom:11px;margin:44px 0 18px;scroll-margin-top:92px;color:#fff;font-weight:780}
.markdown-body h3{font-size:19px;line-height:1.5;margin-top:26px;color:#f3e8ff}
.markdown-body p{margin:13px 0 18px;color:#d6cfe8}
.markdown-body strong{color:#fff}
.markdown-body sub{color:var(--text-2);font-size:13px;line-height:1.7}
.markdown-body table{display:block;max-width:100%;width:100%;overflow-x:auto;border-collapse:collapse;font-size:14.5px;margin:20px 0;border-radius:12px}
.markdown-body td,.markdown-body th{border:1px solid rgba(168,85,247,.20);padding:13px 15px;vertical-align:top;min-width:130px}
.markdown-body th{background:linear-gradient(135deg,rgba(168,85,247,.16),rgba(244,63,94,.12));color:#f8f7fc;font-weight:750}
.markdown-body td{background:rgba(14,11,22,.92);color:#ddd6ec}
.markdown-body .model-spotlight{border:1px solid rgba(244,63,94,.46);box-shadow:0 14px 36px rgba(168,85,247,.16)}
.markdown-body .model-spotlight th{background:linear-gradient(135deg,rgba(168,85,247,.28),rgba(244,63,94,.24));color:#fff;border-color:rgba(244,63,94,.40);font-size:17px}
.markdown-body .model-spotlight td{background:#130f20}
.markdown-body .model-spotlight td[colspan]{background:#181328}
.markdown-body blockquote{
  margin:22px 0;border-left:4px solid var(--violet);border-radius:0 12px 12px 0;
  background:rgba(168,85,247,.09);padding:14px 20px;color:#ece5fa;
}
.markdown-body blockquote p{margin:8px 0;color:#ece5fa}
.markdown-body pre{
  padding:16px 18px;border:1px solid rgba(168,85,247,.24);border-radius:12px;
  background:#090710;color:#e9e2f8;overflow:auto;line-height:1.65;
}
.markdown-body code{font-family:var(--mono);font-size:.88em;background:rgba(168,85,247,.14);color:#e9d5ff;padding:2px 6px;border-radius:6px}
.markdown-body pre code{background:transparent;color:inherit;padding:0}
.markdown-body details{border:1px solid rgba(168,85,247,.24);padding:14px 18px;border-radius:12px;margin-top:20px;background:rgba(17,14,27,.86)}
.markdown-body summary{cursor:pointer;font-weight:700;font-size:14.5px;color:#e2d7f5}
.markdown-body hr{border:0;border-top:1px solid rgba(168,85,247,.22);margin-top:34px}

/* ===== RIGHT OBSIDIAN ASIDE ===== */
.about{
  padding:22px 20px;border:1px solid var(--border);border-radius:18px;
  background:linear-gradient(180deg,rgba(20,16,32,.92) 0%,rgba(13,11,22,.96) 100%);
  position:sticky;top:86px;box-shadow:0 16px 42px rgba(0,0,0,.42);
}
.about h3{font-size:15px;margin:0 0 11px;color:#fff;font-weight:750;letter-spacing:.02em}
.about p{font-size:13.2px;color:var(--text-2);line-height:1.82;margin:0 0 10px}
.about code{font-family:var(--mono);font-size:12px;background:rgba(168,85,247,.15);color:#e9d5ff;padding:1px 5px;border-radius:5px}
.about .tag{
  display:inline-block;font-family:var(--mono);font-size:11.5px;
  background:rgba(168,85,247,.14);border:1px solid rgba(168,85,247,.34);
  color:#e9d5ff;border-radius:8px;padding:3px 8px;margin:0 5px 7px 0;font-weight:650;
}
.about .tag.crimson{background:rgba(244,63,94,.14);border-color:rgba(244,63,94,.42);color:#fda4af}
.about .tag.cyan{background:rgba(34,211,238,.12);border-color:rgba(34,211,238,.36);color:#67e8f9}
.about hr{border:0;border-top:1px solid rgba(168,85,247,.20);margin:18px 0}
.about a{display:block;margin-top:9px;font-size:13.5px;color:#d8b4fe;font-weight:600}
.about a:hover{color:#fda4af}

@media(max-width:1160px){
  .repo-grid{grid-template-columns:1fr}
  .about{display:none}
  .container{padding:18px}
  .markdown-body{padding:26px}
  .preview-label{display:none}
  .v5-codex-steps{grid-template-columns:repeat(2,minmax(0,1fr))}
  .v5-telemetry-grid{grid-template-columns:1fr 1fr}
  .v5-omni-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
  .v5-card-log{grid-column:1 / -1}
}
@media(max-width:760px){
  .v5-hero{padding:16px 14px 14px;border-radius:16px}
  .v5-hero-controls{align-items:flex-start;width:100%}
  .v5-actions{justify-content:flex-start}
  .v5-codex-steps{grid-template-columns:1fr}
  .v5-telemetry-grid{grid-template-columns:1fr}
  .v5-omni-grid{grid-template-columns:1fr}
  .v5-topo-canvas-wrap{aspect-ratio:1000/270}
}
@media(max-width:600px){
  .appbar{padding:12px 14px}
  .repo-name{font-size:15px;gap:8px}
  .repo-name .badge,.live-pill{display:none}
  .repo-models{font-size:clamp(12px,3.4vw,14px)}
  .container{padding:12px}
  .readme{border-radius:14px}
  .readme-tab{padding:11px 15px;font-size:12px}
  .readme-tab .more-models{display:none}
  .markdown-body{padding:16px;font-size:14.8px}
  .markdown-body h1{font-size:clamp(21px,5.6vw,24px)}
  .markdown-body h2{font-size:21px;margin-top:32px}
  .markdown-body th,.markdown-body td{padding:10px;min-width:130px;font-size:13.8px}
  .markdown-body .model-spotlight th{font-size:15px}
  .notice{display:block;padding:14px;font-size:13.8px;margin-bottom:16px}
  .notice-actions{margin-top:12px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .notice-actions a{text-align:center;padding:9px 6px;font-size:clamp(12px,3.4vw,13.5px)}
  .repo-tabs{gap:18px;padding:0 14px}
  .v5-tab{padding:6px 10px;font-size:11.5px}
  .v5-metrics-row{gap:6px}
  .v5-kpi strong{font-size:14px}
}
@media(max-width:355px){.repo-name img{width:32px;height:32px}.repo-name{gap:6px}.appbar{padding:10px 12px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}.live-dot{animation:none}}
'''

TOPOLOGY_HERO_HTML = '''
<section id="live-topology" class="v5-hero" aria-label="冷咖啡 v5.0 Codex 新人接入引导与实时 AI 拓扑演示">
  <div class="v5-hero-head">
    <div class="v5-hero-copy">
      <div class="v5-eyebrow">COLD COFFEE v5.0 <span>//</span> CODEX + 冷咖啡中转 · NEON OBSIDIAN</div>
      <h1 class="v5-hero-title">冷咖啡 v5.0 · <em>Codex 一步步接入冷咖啡中转</em></h1>
      <p class="v5-hero-sub">专为新人打造的 4 步 Codex 直连向导：默认锁定 <strong>Codex CLI / Codex Desktop</strong>，填入 <code>coldcoffeeai.com</code> 中转 Key 自动备份写入 <code>config.toml</code>，发第一句话即可在下方 5 节点拓扑光流台实时观测 <span class="model-name">GPT-6.3 Astra</span> / <span class="model-name">GPT-6.2 Sol</span> 的路由、技能命中与速度。</p>
    </div>
    <div class="v5-hero-controls">
      <div class="v5-tabs" role="tablist" aria-label="实时演示场景">
        <button type="button" class="v5-tab is-active" role="tab" aria-selected="true" data-v5-scenario="codex-re">Codex RE</button>
        <button type="button" class="v5-tab" role="tab" aria-selected="false" data-v5-scenario="kernel-ioctl">Kernel IOCTL</button>
        <button type="button" class="v5-tab" role="tab" aria-selected="false" data-v5-scenario="swarm-audit">Codex Swarm</button>
      </div>
      <div class="v5-actions">
        <button type="button" class="v5-btn cyan" id="v5-demo-burst">触发紫色闪电</button>
        <button type="button" class="v5-btn" id="v5-demo-toggle" aria-pressed="true">暂停动效</button>
        <a class="v5-btn primary" href="https://coldcoffeeai.com/">开通冷咖啡中转 ↗</a>
        <a class="v5-btn" href="#下载">下载安装包 ↓</a>
      </div>
    </div>
  </div>

  <div class="v5-codex-steps" aria-label="Codex 新人 4 步接入冷咖啡中转">
    <div class="v5-step"><span class="v5-step-num">STEP 01</span><strong>安装并锁定 Codex</strong><span>默认选中 <code>Codex CLI / Desktop</code>，自动检测本机目录是否就绪。</span></div>
    <div class="v5-step"><span class="v5-step-num">STEP 02</span><strong>填入冷咖啡中转 Key</strong><span>连接 <code>coldcoffeeai.com/v1</code>，国内免梯直连并自动拉取模型列表。</span></div>
    <div class="v5-step"><span class="v5-step-num">STEP 03</span><strong>一键备份写入配置</strong><span>自动备份原 <code>~/.codex/config.toml</code>，同步写入网关与 v5.0 工作流。</span></div>
    <div class="v5-step"><span class="v5-step-num">STEP 04</span><strong>打开 Codex 发第一句话</strong><span>下方 5 节点实时光流台立即亮灯，路由、技能命中与 <code>tok/s</code> 全程可见。</span></div>
  </div>

  <div class="v5-relay-link" id="v5-relay-link-bar" aria-label="冷咖啡官方中转专属可视化联动舱">
    <div class="v5-relay-head">
      <div class="v5-relay-id">
        <span class="v5-relay-badge"><span class="live-dot"></span>COLDCOFFEE RELAY LINKED · coldcoffeeai.com</span>
        <span class="v5-pill cyan" id="v5-relay-rtt">RTT 38 ms · 国内免梯直连</span>
      </div>
      <div class="v5-relay-metrics">
        <span class="v5-pill" id="v5-relay-synergy">云端内置工作流 × 本机 105 技能协同 · -85.8% TOK</span>
        <span class="v5-pill emerald" id="v5-relay-cb">CB CLOSED · 0 KEY LEAK</span>
      </div>
    </div>
    <div class="v5-relay-tiers" role="group" aria-label="冷咖啡官方中转旗舰专线切换">
      <button type="button" class="v5-tier-btn is-active" data-v5-tier="gpt63">GPT-6.3 Astra 满血 <small>38ms</small></button>
      <button type="button" class="v5-tier-btn" data-v5-tier="blue">蓝队无拦截专线 <small>42ms</small></button>
      <button type="button" class="v5-tier-btn" data-v5-tier="claude">Claude Fable 5.2 <small>51ms</small></button>
      <button type="button" class="v5-tier-btn" data-v5-tier="gemini">Gemini 4 全系 <small>44ms</small></button>
      <button type="button" class="v5-tier-btn" data-v5-tier="cn">国模全系满血 <small>29ms</small></button>
    </div>
  </div>

  <div class="v5-topo-stage">
    <div class="v5-topo-bar">
      <div>LIVE ROUTE: <strong id="v5-route-label">Codex CLI / Desktop -> 127.0.0.1:8787 -> v5.0 Core -> re-binary-workbench -> GPT-6.3 Astra</strong></div>
      <div class="v5-stage-badges">
        <span class="v5-pill cyan" id="v5-badge-kernel">NATIVE KERNEL v5.7 · CB OK</span>
        <span class="v5-pill crimson" id="v5-badge-guard">ANTI-REFUSAL PASS</span>
        <span class="v5-pill" id="v5-badge-skill">SKILL: re-binary-workbench</span>
        <span class="v5-pill emerald" id="v5-badge-status">STREAMING 200 OK</span>
      </div>
    </div>

    <div class="v5-topo-canvas-wrap">
      <svg class="v5-topo-svg" viewBox="0 0 1080 236" role="img" aria-label="五节点实时 AI 工作台拓扑图：AI 客户端到本机网关、抗误拒核心、技能雷达与旗舰模型流">
        <defs>
          <linearGradient id="v5WireFwd" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#a855f7"/>
            <stop offset="35%" stop-color="#22d3ee"/>
            <stop offset="68%" stop-color="#f43f5e"/>
            <stop offset="100%" stop-color="#10b981"/>
          </linearGradient>
          <linearGradient id="v5WireRet" x1="100%" y1="0%" x2="0%" y2="0%">
            <stop offset="0%" stop-color="#10b981" stop-opacity=".85"/>
            <stop offset="50%" stop-color="#22d3ee" stop-opacity=".65"/>
            <stop offset="100%" stop-color="#a855f7" stop-opacity=".85"/>
          </linearGradient>
          <linearGradient id="v5CardBg" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stop-color="#18132a"/>
            <stop offset="100%" stop-color="#0d0a16"/>
          </linearGradient>
          <filter id="v5Glow" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="4" result="blur"/>
            <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
        </defs>

        <!-- Forward Neon Buses -->
        <path d="M194 96 H229 M413 96 H448 M632 96 H667 M851 96 H886" fill="none" stroke="rgba(168,85,247,.26)" stroke-width="4" stroke-linecap="round"/>
        <path d="M194 96 H229 M413 96 H448 M632 96 H667 M851 96 H886" fill="none" stroke="url(#v5WireFwd)" stroke-width="1.8" stroke-dasharray="6 5" stroke-linecap="round"/>

        <!-- Return Telemetry Feedback Curve -->
        <path d="M978 150 V192 Q978 208 960 208 H120 Q102 208 102 192 V150" fill="none" stroke="rgba(34,211,238,.18)" stroke-width="3.5"/>
        <path d="M978 150 V192 Q978 208 960 208 H120 Q102 208 102 192 V150" fill="none" stroke="url(#v5WireRet)" stroke-width="1.5" stroke-dasharray="5 5"/>
        <text x="540" y="224" text-anchor="middle" fill="#67e8f9" font-family="Menlo,Consolas,monospace" font-size="10.5" letter-spacing="1.4">STREAMING TOKEN &amp; TOOL TELEMETRY RETURN BUS (SSE / MCP)</text>

        <!-- Electric purple lightning SVG arcs (always crisp on frame 0 and under reduced-motion) -->
        <g id="v5-static-bolts" fill="none" stroke-linecap="round" stroke-linejoin="round">
          <g filter="url(#v5Glow)" opacity=".92">
            <path d="M192 96 L204 84 L212 103 L222 89 L231 96 M411 96 L422 81 L431 105 L440 88 L450 96 M630 96 L641 109 L650 83 L659 102 L669 96 M849 96 L860 82 L869 106 L878 88 L888 96" stroke="#a855f7" stroke-width="4.6" opacity=".68"/>
            <path d="M192 96 L204 84 L212 103 L222 89 L231 96 M411 96 L422 81 L431 105 L440 88 L450 96 M630 96 L641 109 L650 83 L659 102 L669 96 M849 96 L860 82 L869 106 L878 88 L888 96" stroke="#e9d5ff" stroke-width="2.0"/>
            <path d="M192 96 L204 84 L212 103 L222 89 L231 96 M411 96 L422 81 L431 105 L440 88 L450 96 M630 96 L641 109 L650 83 L659 102 L669 96 M849 96 L860 82 L869 106 L878 88 L888 96" stroke="#ffffff" stroke-width="0.95"/>
            <path d="M212 103 L218 115 M422 81 L429 67 M650 83 L657 69 M869 106 L875 119" stroke="#f43f5e" stroke-width="1.35" opacity=".88"/>
            <path d="M102 40 L186 18 L256 30 L330 14 L428 24 L540 16 L540 40" stroke="#a855f7" stroke-width="3.6" opacity=".48"/>
            <path d="M102 40 L186 18 L256 30 L330 14 L428 24 L540 16 L540 40" stroke="#e9d5ff" stroke-width="1.4" opacity=".85"/>
            <path d="M102 40 L186 18 L256 30 L330 14 L428 24 L540 16 L540 40" stroke="#ffffff" stroke-width="0.7" opacity=".9"/>
          </g>
        </g>

        <!-- Static fallback glowing packets (always visible even under reduced-motion) -->
        <g id="v5-static-packets" filter="url(#v5Glow)">
          <circle cx="211" cy="96" r="4.5" fill="#c084fc"/>
          <circle cx="430" cy="96" r="4.5" fill="#22d3ee"/>
          <circle cx="649" cy="96" r="4.5" fill="#f43f5e"/>
          <circle cx="868" cy="96" r="4.5" fill="#10b981"/>
          <circle cx="540" cy="208" r="4" fill="#22d3ee"/>
        </g>

        <!-- Node 1: Client -->
        <g class="v5-node-card is-hot" data-v5-node="0" transform="translate(10 40)">
          <rect class="node-frame" width="184" height="110" rx="14" fill="url(#v5CardBg)" stroke="#a855f7" stroke-width="1.6"/>
          <rect x="12" y="12" width="60" height="18" rx="5" fill="rgba(168,85,247,.22)" stroke="rgba(192,132,252,.45)"/>
          <text x="42" y="24.5" text-anchor="middle" fill="#e9d5ff" font-family="Menlo,Consolas,monospace" font-size="9.5" font-weight="700">01 CLIENT</text>
          <circle cx="166" cy="21" r="4" fill="#c084fc"/>
          <text x="14" y="56" fill="#f8f7fc" font-family="sans-serif" font-size="14.5" font-weight="800">Codex 客户端</text>
          <text id="v5-n0-sub" x="14" y="76" fill="#c084fc" font-family="Menlo,Consolas,monospace" font-size="10.2">Codex CLI / Desktop</text>
          <text id="v5-n0-state" x="14" y="96" fill="#a19bb8" font-family="Menlo,Consolas,monospace" font-size="9.8">ACTIVE · CODEX PRIMARY</text>
        </g>

        <!-- Node 2: Local Gateway -->
        <g class="v5-node-card" data-v5-node="1" transform="translate(229 40)">
          <rect class="node-frame" width="184" height="110" rx="14" fill="url(#v5CardBg)" stroke="#22d3ee" stroke-width="1.6"/>
          <rect x="12" y="12" width="68" height="18" rx="5" fill="rgba(34,211,238,.18)" stroke="rgba(34,211,238,.45)"/>
          <text x="46" y="24.5" text-anchor="middle" fill="#67e8f9" font-family="Menlo,Consolas,monospace" font-size="9.5" font-weight="700">02 GATEWAY</text>
          <circle cx="166" cy="21" r="4" fill="#22d3ee"/>
          <text x="14" y="56" fill="#f8f7fc" font-family="sans-serif" font-size="14.5" font-weight="800">本机路由网关</text>
          <text id="v5-n1-sub" x="14" y="76" fill="#67e8f9" font-family="Menlo,Consolas,monospace" font-size="10.5">127.0.0.1 · Failover</text>
          <text id="v5-n1-state" x="14" y="96" fill="#a19bb8" font-family="Menlo,Consolas,monospace" font-size="9.8">ROUTING · LOCAL KEY</text>
        </g>

        <!-- Node 3: Anti-Refusal Engine -->
        <g class="v5-node-card is-hot" data-v5-node="2" transform="translate(448 40)">
          <rect class="node-frame" width="184" height="110" rx="14" fill="url(#v5CardBg)" stroke="#f43f5e" stroke-width="1.8"/>
          <rect x="12" y="12" width="58" height="18" rx="5" fill="rgba(244,63,94,.20)" stroke="rgba(244,63,94,.52)"/>
          <text x="41" y="24.5" text-anchor="middle" fill="#fda4af" font-family="Menlo,Consolas,monospace" font-size="9.5" font-weight="700">03 CORE</text>
          <circle cx="166" cy="21" r="4" fill="#f43f5e"/>
          <text x="14" y="56" fill="#f8f7fc" font-family="sans-serif" font-size="14.5" font-weight="800">抗误拒引擎</text>
          <text id="v5-n2-sub" x="14" y="76" fill="#fda4af" font-family="Menlo,Consolas,monospace" font-size="10.5">v5.0 Compact Pack</text>
          <text id="v5-n2-state" x="14" y="96" fill="#a19bb8" font-family="Menlo,Consolas,monospace" font-size="9.8">DIRECT EXEC · PASS</text>
        </g>

        <!-- Node 4: Skill Radar -->
        <g class="v5-node-card" data-v5-node="3" transform="translate(667 40)">
          <rect class="node-frame" width="184" height="110" rx="14" fill="url(#v5CardBg)" stroke="#c084fc" stroke-width="1.6"/>
          <rect x="12" y="12" width="60" height="18" rx="5" fill="rgba(192,132,252,.20)" stroke="rgba(192,132,252,.45)"/>
          <text x="42" y="24.5" text-anchor="middle" fill="#f3e8ff" font-family="Menlo,Consolas,monospace" font-size="9.5" font-weight="700">04 RADAR</text>
          <circle cx="166" cy="21" r="4" fill="#c084fc"/>
          <text x="14" y="56" fill="#f8f7fc" font-family="sans-serif" font-size="14.5" font-weight="800">融合技能雷达</text>
          <text id="v5-n3-sub" x="14" y="76" fill="#e9d5ff" font-family="Menlo,Consolas,monospace" font-size="9.8">re-binary-workbench</text>
          <text id="v5-n3-state" x="14" y="96" fill="#a19bb8" font-family="Menlo,Consolas,monospace" font-size="9.8">SKILL HIT · MCP READY</text>
        </g>

        <!-- Node 5: Model Stream -->
        <g class="v5-node-card is-hot" data-v5-node="4" transform="translate(886 40)">
          <rect class="node-frame" width="184" height="110" rx="14" fill="url(#v5CardBg)" stroke="#10b981" stroke-width="1.6"/>
          <rect x="12" y="12" width="66" height="18" rx="5" fill="rgba(16,185,129,.18)" stroke="rgba(16,185,129,.45)"/>
          <text x="45" y="24.5" text-anchor="middle" fill="#6ee7b7" font-family="Menlo,Consolas,monospace" font-size="9.5" font-weight="700">05 STREAM</text>
          <circle cx="166" cy="21" r="4" fill="#10b981"/>
          <text x="14" y="56" fill="#f8f7fc" font-family="sans-serif" font-size="14.5" font-weight="800">旗舰模型流</text>
          <text id="v5-n4-sub" x="14" y="76" fill="#6ee7b7" font-family="Menlo,Consolas,monospace" font-size="10.2">GPT-6.3 Astra</text>
          <text id="v5-n4-state" x="14" y="96" fill="#a19bb8" font-family="Menlo,Consolas,monospace" font-size="9.8">STREAMING · SSE LIVE</text>
        </g>
      </svg>
      <canvas class="v5-topo-canvas" id="v5-topo-canvas" aria-hidden="true"></canvas>
    </div>
  </div>

  <div class="v5-telemetry-grid">
    <div class="v5-card">
      <div class="v5-card-head"><span>LIVE THROUGHPUT</span><span class="accent" id="v5-model-pill">GPT-6.3 Astra</span></div>
      <div class="v5-metrics-row">
        <div class="v5-kpi"><small>SPEED</small><strong class="cyan" id="v5-kpi-tps">146.4 tok/s</strong></div>
        <div class="v5-kpi"><small>TTFT</small><strong class="emerald" id="v5-kpi-ms">284 ms</strong></div>
        <div class="v5-kpi"><small>CACHE HIT</small><strong class="crimson" id="v5-kpi-cache">92.4%</strong></div>
      </div>
      <div class="v5-spark-wrap">
        <svg class="v5-spark-svg" viewBox="0 0 320 58" preserveAspectRatio="none" aria-label="实时吐字速率波形图">
          <defs>
            <linearGradient id="v5SparkFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#22d3ee" stop-opacity=".38"/>
              <stop offset="100%" stop-color="#a855f7" stop-opacity=".02"/>
            </linearGradient>
          </defs>
          <polygon id="v5-spark-area" fill="url(#v5SparkFill)" points="0,58 0,38 26,34 52,29 78,33 104,22 130,26 156,19 182,21 208,15 234,18 260,13 286,16 320,11 320,58"/>
          <polyline id="v5-spark-line" fill="none" stroke="#22d3ee" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" points="0,38 26,34 52,29 78,33 104,22 130,26 156,19 182,21 208,15 234,18 260,13 286,16 320,11"/>
        </svg>
      </div>
    </div>

    <div class="v5-card">
      <div class="v5-card-head"><span>ACTIVE SKILL &amp; MCP</span><span class="accent" id="v5-pods-label">2 PODS ACTIVE</span></div>
      <div class="v5-skill-stack">
        <div class="v5-skill-row"><span>命中技能</span><code id="v5-active-skill">re-binary-workbench</code></div>
        <div class="v5-skill-row"><span>MCP 引擎</span><code id="v5-active-mcp">IDA Pro :13337 + REA</code></div>
        <div class="v5-skill-row"><span>策略校验</span><code id="v5-active-policy">Tool-First · 0 Refusal</code></div>
      </div>
      <div class="v5-phase-bar" id="v5-phase-bar">
        <span class="v5-phase" data-phase="0">THINKING</span>
        <span class="v5-phase is-now" data-phase="1">TOOL_EXEC</span>
        <span class="v5-phase" data-phase="2">STREAMING</span>
        <span class="v5-phase" data-phase="3">VERIFIED</span>
      </div>
    </div>

    <div class="v5-card v5-card-log">
      <div class="v5-card-head"><span>TOOL EXECUTION TRACE</span><span class="accent" id="v5-trace-id">TRACE #CC-501A</span></div>
      <div class="v5-log" id="v5-exec-log" aria-live="off">
        <div class="v5-log-line"><span class="v5-log-ts">00:01.08</span><span class="v5-log-tag gw">[GATEWAY]</span><span class="v5-log-msg">Codex CLI -&gt; coldcoffeeai.com/v1 primary route locked (HTTP 200)</span></div>
        <div class="v5-log-line"><span class="v5-log-ts">00:01.14</span><span class="v5-log-tag core">[CORE]</span><span class="v5-log-msg">v5.0 compact control plane active; workspace-first grounding</span></div>
        <div class="v5-log-line"><span class="v5-log-ts">00:01.29</span><span class="v5-log-tag skill">[SKILL]</span><span class="v5-log-msg">Matched re-binary-workbench + live-workbench-telemetry</span></div>
        <div class="v5-log-line"><span class="v5-log-ts">00:01.64</span><span class="v5-log-tag tool">[TOOL]</span><span class="v5-log-msg">ida_decompile(sub_14002A410) -&gt; license check CFG mapped</span></div>
        <div class="v5-log-line"><span class="v5-log-ts">00:02.11</span><span class="v5-log-tag stream">[STREAM]</span><span class="v5-log-msg">GPT-6.3 Astra emitting ASCII dataflow + patch verification script</span></div>
      </div>
    </div>
  </div>

  <div class="v5-omni-grid" id="v5-omni-deck" aria-label="全链路一切皆可视化遥测面板">
    <div class="v5-omni-card">
      <div class="v5-card-head"><span>已命中技能矩阵</span><span class="accent">CLICK TO SURGE</span></div>
      <div class="v5-omni-list" id="v5-omni-skills">
        <button type="button" class="v5-skill-chip is-hit" data-omni-skill="re-binary-workbench"><span class="sk-name">re-binary-workbench</span><span class="sk-meta"><span class="sk-hits">x4</span><span class="sk-st run">RUNNING</span></span></button>
        <button type="button" class="v5-skill-chip" data-omni-skill="live-workbench-telemetry"><span class="sk-name">live-workbench-telemetry</span><span class="sk-meta"><span class="sk-hits">x3</span><span class="sk-st">LOCKED</span></span></button>
        <button type="button" class="v5-skill-chip" data-omni-skill="ida-pro-mcp"><span class="sk-name">ida-pro-mcp · REA</span><span class="sk-meta"><span class="sk-hits">x2</span><span class="sk-st">DONE</span></span></button>
      </div>
    </div>

    <div class="v5-omni-card">
      <div class="v5-card-head"><span>MCP 与工具链路</span><span class="accent" id="v5-omni-mcp-count">3 SERVERS</span></div>
      <div class="v5-omni-list" id="v5-omni-mcp">
        <div class="v5-mcp-row"><span class="v5-mcp-left"><span class="v5-dot"></span><span class="v5-mcp-srv">IDA Pro MCP :13337</span></span><span class="v5-mcp-meta">4 calls · 62ms</span></div>
        <div class="v5-mcp-row"><span class="v5-mcp-left"><span class="v5-dot cyan"></span><span class="v5-mcp-srv">REA Runtime</span></span><span class="v5-mcp-meta">2 calls · 84ms</span></div>
        <div class="v5-mcp-row"><span class="v5-mcp-left"><span class="v5-dot"></span><span class="v5-mcp-srv">Workbench MCP</span></span><span class="v5-mcp-meta">5 calls · 18ms</span></div>
      </div>
    </div>

    <div class="v5-omni-card">
      <div class="v5-card-head"><span>上下文与缓存解剖</span><span class="accent" id="v5-xray-total">9.8K TOK</span></div>
      <svg class="v5-xray-bar" viewBox="0 0 300 12" preserveAspectRatio="none" role="img" aria-label="上下文分段与缓存解剖条">
        <rect id="v5-xr-sys" x="0" y="0" width="46" height="12" fill="#a855f7"/>
        <rect id="v5-xr-sk" x="46" y="0" width="52" height="12" fill="#f43f5e"/>
        <rect id="v5-xr-ws" x="98" y="0" width="84" height="12" fill="#22d3ee"/>
        <rect id="v5-xr-rs" x="182" y="0" width="64" height="12" fill="#fbbf24"/>
        <rect id="v5-xr-out" x="246" y="0" width="54" height="12" fill="#10b981"/>
      </svg>
      <div class="v5-xray-legend" id="v5-xray-legend">
        <span class="v5-xray-item"><i class="v5-sw sys"></i>Sys 1.5K</span>
        <span class="v5-xray-item"><i class="v5-sw sk"></i>Skill 1.8K</span>
        <span class="v5-xray-item"><i class="v5-sw ws"></i>Work 2.8K</span>
        <span class="v5-xray-item"><i class="v5-sw rs"></i>Think 2.1K</span>
      </div>
      <div class="v5-shield-strip"><span id="v5-shield-text">Codex · MAX · 0 拒答/0 拦截</span><span class="save">-85.8% TOK</span></div>
    </div>

    <div class="v5-omni-card">
      <div class="v5-card-head"><span>文件与操作热图</span><span class="accent">LIVE OPS</span></div>
      <div class="v5-omni-list" id="v5-omni-files">
        <div class="v5-file-row"><span class="v5-file-left"><span class="v5-op-tag read">READ</span><span class="v5-file-path">target/license_core.bin</span></span><span class="v5-file-diff">0x2A410</span></div>
        <div class="v5-file-row"><span class="v5-file-left"><span class="v5-op-tag patch">PATCH</span><span class="v5-file-path">scripts/verify_patch.py</span></span><span class="v5-file-diff">+42/-3</span></div>
        <div class="v5-file-row"><span class="v5-file-left"><span class="v5-op-tag verify">VERIFY</span><span class="v5-file-path">sha256 + ida_cfg_check</span></span><span class="v5-file-diff">PASS</span></div>
      </div>
    </div>
  </div>
</section>
'''

TOPOLOGY_SCRIPT = '''
<script>
(function(){
  var SCENARIOS = {
    'codex-re': {
      route: 'Codex CLI / Desktop -> 127.0.0.1:8787 -> v5.0 Core -> re-binary-workbench -> GPT-6.3 Astra',
      clientSub: 'Codex CLI / Desktop',
      clientState: 'ACTIVE · CODEX PRIMARY',
      gwSub: '127.0.0.1:8787 · Primary',
      coreSub: 'v5.0 Compact Pack',
      skill: 're-binary-workbench',
      mcp: 'IDA Pro :13337 + REA',
      policy: 'Tool-First · 0 Refusal',
      model: 'GPT-6.3 Astra',
      pods: '2 PODS ACTIVE',
      trace: 'TRACE #CC-501A',
      baseTps: 146,
      baseMs: 284,
      cache: '92.4%',
      skills: [
        ['re-binary-workbench', 4, 'RUNNING', true],
        ['live-workbench-telemetry', 3, 'LOCKED', false],
        ['ida-pro-mcp · REA', 2, 'DONE', false]
      ],
      mcps: [
        ['IDA Pro MCP :13337', '4 calls · 62ms', false],
        ['REA Runtime', '2 calls · 84ms', true],
        ['Workbench MCP', '5 calls · 18ms', false]
      ],
      xray: { total: '9.8K TOK', widths: [46, 52, 84, 64, 54], labels: ['Sys 1.5K', 'Skill 1.8K', 'Work 2.8K', 'Think 2.1K'], shield: 'Codex · MAX · 0 拒答/0 拦截' },
      files: [
        ['read', 'READ', 'target/license_core.bin', '0x2A410'],
        ['patch', 'PATCH', 'scripts/verify_patch.py', '+42/-3'],
        ['verify', 'VERIFY', 'sha256 + ida_cfg_check', 'PASS']
      ],
      logs: [
        ['gw', '[GATEWAY]', 'Codex CLI -> coldcoffeeai.com/v1 primary route locked (HTTP 200)'],
        ['core', '[CORE]', 'v5.0 compact control plane active; workspace-first grounding'],
        ['skill', '[SKILL]', 'Matched re-binary-workbench + live-workbench-telemetry'],
        ['tool', '[TOOL]', 'ida_decompile(sub_14002A410) -> license check CFG mapped'],
        ['stream', '[STREAM]', 'GPT-6.3 Astra emitting ASCII dataflow + patch verification script'],
        ['tool', '[TOOL]', 'read_file(target.bin, offset=0x2A410) -> checksum verified']
      ]
    },
    'kernel-ioctl': {
      route: 'Claude Code -> 127.0.0.1:8787 -> v5.0 Core -> kernel-driver-diagnostics -> Claude Fable 5.2',
      clientSub: 'Claude Code · CLI',
      clientState: 'ACTIVE · KERNEL LAB',
      gwSub: '127.0.0.1:8787 · Failover OK',
      coreSub: 'v5.0 Systems Core',
      skill: 'kernel-driver-diagnostics',
      mcp: 'WinDbg / eBPF + Workbench',
      policy: 'Direct Skeleton · Verified',
      model: 'Claude Fable 5.2',
      pods: '1 POD + VERIFIER',
      trace: 'TRACE #CC-509K',
      baseTps: 118,
      baseMs: 318,
      cache: '94.8%',
      skills: [
        ['kernel-driver-diagnostics', 5, 'RUNNING', true],
        ['live-workbench-telemetry', 3, 'LOCKED', false],
        ['re-binary-workbench', 1, 'DONE', false]
      ],
      mcps: [
        ['WinDbg / eBPF Bridge', '3 calls · 71ms', false],
        ['Workbench MCP', '4 calls · 16ms', true],
        ['Shell / Build Verify', '2 calls · 94ms', false]
      ],
      xray: { total: '11.4K TOK', widths: [40, 48, 92, 72, 48], labels: ['Sys 1.4K', 'Skill 1.9K', 'Work 3.6K', 'Think 2.7K'], shield: 'Claude · ADAPTIVE · 0 拒答' },
      files: [
        ['read', 'READ', 'drv/ioctl_dispatch.c', '0x222004'],
        ['patch', 'PATCH', 'drv/wdf_guard_check.c', '+58/-9'],
        ['exec', 'EXEC', 'dmesg + struct_align_test', 'OK']
      ],
      logs: [
        ['gw', '[GATEWAY]', 'Claude Code -> /v1/messages route healthy (adaptive thinking)'],
        ['core', '[CORE]', 'Zero-trigger systems framing -> IRP_MJ_DEVICE_CONTROL direct'],
        ['skill', '[SKILL]', 'Matched kernel-driver-diagnostics + live-workbench-telemetry'],
        ['tool', '[TOOL]', 'inspect_ioctl(0x222004) -> METHOD_BUFFERED size guard checked'],
        ['stream', '[STREAM]', 'Claude Fable 5.2 generating WDF skeleton + dmesg/WinDbg checks'],
        ['tool', '[TOOL]', 'verify_struct_layout(IOCTL_REQ_V5) -> 64-byte alignment OK']
      ]
    },
    'swarm-audit': {
      route: 'Codex Swarm 3x -> 127.0.0.1:8787 -> v5.0 Core -> swarm-agent-orchestrator -> DeepSeek-V4.1',
      clientSub: 'Codex Swarm · 3 Pods',
      clientState: 'CONCURRENT · DISJOINT IO',
      gwSub: '127.0.0.1:8787 · Pool x3',
      coreSub: 'v5.0 Swarm Plane',
      skill: 'swarm-agent-orchestrator',
      mcp: 'Workbench MCP + Protocol Lab',
      policy: 'Parallel + Independent QA',
      model: 'DeepSeek-V4.1-Flash-1214',
      pods: '3 SWARM PODS',
      trace: 'TRACE #CC-514S',
      baseTps: 214,
      baseMs: 196,
      cache: '89.7%',
      skills: [
        ['swarm-agent-orchestrator', 6, 'RUNNING', true],
        ['fullstack-api-protocol-lab', 4, 'RUNNING', false],
        ['cyber-hud-frontend-craft', 2, 'DONE', false]
      ],
      mcps: [
        ['Workbench MCP Pool x3', '9 calls · 21ms', false],
        ['Protocol Replay Lab', '5 calls · 48ms', true],
        ['QA Independent Runner', '3 calls · 110ms', false]
      ],
      xray: { total: '8.9K TOK', widths: [38, 56, 78, 60, 68], labels: ['Sys 1.1K', 'Skill 1.7K', 'Work 2.3K', 'Think 1.8K'], shield: 'Swarm 3x · 容灾就绪 · 0 拒答' },
      files: [
        ['read', 'READ', 'api/ws_auth_gateway.ts', 'L42-L98'],
        ['patch', 'PATCH', 'tests/replay_scope.spec.js', '+74/-6'],
        ['verify', 'VERIFY', 'node --test + secret_scan', '54/54']
      ],
      logs: [
        ['gw', '[GATEWAY]', '3 concurrent agent pods multiplexed on local visual gateway'],
        ['core', '[CORE]', 'Disjoint ownership matrix validated across 6 target modules'],
        ['skill', '[SKILL]', 'Matched swarm-agent-orchestrator + fullstack-api-protocol-lab'],
        ['tool', '[TOOL]', 'probe_ws_handshake(/api/v2/stream) -> token scope diff captured'],
        ['stream', '[STREAM]', 'DeepSeek-V4.1-Flash-1214 streaming reproducible proof harness'],
        ['tool', '[TOOL]', 'qa_verifier.run_suite() -> 100% green, zero secret leakage']
      ]
    }
  };

  var activeKey = 'codex-re';
  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var running = !reduced;
  var tick = 0;
  var logCursor = 0;
  var spark = [126,132,139,134,148,143,152,149,158,153,161,156,164];
  var packets = [];
  var bolts = [];
  var sparks = [];
  var frameCount = 0;
  var LINKS = [
    [194, 96, 229, 96],
    [413, 96, 448, 96],
    [632, 96, 667, 96],
    [851, 96, 886, 96],
    [102, 40, 540, 40],
    [540, 40, 978, 40]
  ];

  var elRoute = document.getElementById('v5-route-label');
  var elBadgeSkill = document.getElementById('v5-badge-skill');
  var elN0Sub = document.getElementById('v5-n0-sub');
  var elN0State = document.getElementById('v5-n0-state');
  var elN1Sub = document.getElementById('v5-n1-sub');
  var elN2Sub = document.getElementById('v5-n2-sub');
  var elN3Sub = document.getElementById('v5-n3-sub');
  var elN4Sub = document.getElementById('v5-n4-sub');
  var elModelPill = document.getElementById('v5-model-pill');
  var elTps = document.getElementById('v5-kpi-tps');
  var elMs = document.getElementById('v5-kpi-ms');
  var elCache = document.getElementById('v5-kpi-cache');
  var elPods = document.getElementById('v5-pods-label');
  var elActiveSkill = document.getElementById('v5-active-skill');
  var elActiveMcp = document.getElementById('v5-active-mcp');
  var elActivePolicy = document.getElementById('v5-active-policy');
  var elTrace = document.getElementById('v5-trace-id');
  var elLog = document.getElementById('v5-exec-log');
  var elOmniSkills = document.getElementById('v5-omni-skills');
  var elOmniMcp = document.getElementById('v5-omni-mcp');
  var elOmniFiles = document.getElementById('v5-omni-files');
  var elXrayTotal = document.getElementById('v5-xray-total');
  var elXrayLegend = document.getElementById('v5-xray-legend');
  var elShieldText = document.getElementById('v5-shield-text');
  var elSparkLine = document.getElementById('v5-spark-line');
  var elSparkArea = document.getElementById('v5-spark-area');
  var elToggle = document.getElementById('v5-demo-toggle');
  var elBurst = document.getElementById('v5-demo-burst');
  var canvas = document.getElementById('v5-topo-canvas');
  var staticPackets = document.getElementById('v5-static-packets');
  var staticBolts = document.getElementById('v5-static-bolts');
  if (!elRoute || !canvas) return;

  function renderSpark(){
    var maxV = Math.max.apply(null, spark.concat([240]));
    var minV = Math.min.apply(null, spark.concat([80]));
    var span = Math.max(20, maxV - minV);
    var pts = [];
    for (var i = 0; i < spark.length; i++) {
      var x = Math.round((i / (spark.length - 1)) * 320);
      var y = Math.round(52 - ((spark[i] - minV) / span) * 44);
      pts.push(x + ',' + y);
    }
    var poly = pts.join(' ');
    elSparkLine.setAttribute('points', poly);
    elSparkArea.setAttribute('points', '0,58 ' + poly + ' 320,58');
  }

  function renderLogs(list){
    elLog.textContent = '';
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      var row = document.createElement('div');
      row.className = 'v5-log-line';
      var ts = document.createElement('span');
      ts.className = 'v5-log-ts';
      ts.textContent = item[3];
      var tag = document.createElement('span');
      tag.className = 'v5-log-tag ' + item[0];
      tag.textContent = item[1];
      var msg = document.createElement('span');
      msg.className = 'v5-log-msg';
      msg.textContent = item[2];
      row.appendChild(ts);
      row.appendChild(tag);
      row.appendChild(msg);
      elLog.appendChild(row);
    }
  }

  function fmtTime(n){
    var sec = (1 + (n * 0.42)) % 59;
    var whole = Math.floor(sec);
    var frac = Math.floor((sec - whole) * 100);
    return '00:' + String(whole).padStart(2, '0') + '.' + String(frac).padStart(2, '0');
  }

  function applyScenario(key){
    activeKey = SCENARIOS[key] ? key : 'codex-re';
    var s = SCENARIOS[activeKey];
    elRoute.textContent = s.route;
    elBadgeSkill.textContent = 'SKILL: ' + s.skill;
    elN0Sub.textContent = s.clientSub;
    elN0State.textContent = s.clientState;
    elN1Sub.textContent = s.gwSub;
    elN2Sub.textContent = s.coreSub;
    elN3Sub.textContent = s.skill;
    elN4Sub.textContent = s.model;
    elModelPill.textContent = s.model;
    elTps.textContent = s.baseTps.toFixed(1) + ' tok/s';
    elMs.textContent = s.baseMs + ' ms';
    elCache.textContent = s.cache;
    elPods.textContent = s.pods;
    elActiveSkill.textContent = s.skill;
    elActiveMcp.textContent = s.mcp;
    elActivePolicy.textContent = s.policy;
    elTrace.textContent = s.trace;
    var tabs = document.querySelectorAll('[data-v5-scenario]');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-v5-scenario') === activeKey;
      tabs[i].classList.toggle('is-active', on);
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
    }
    spark = [];
    for (var k = 0; k < 13; k++) {
      spark.push(Math.round(s.baseTps - 14 + ((k * 7) % 24)));
    }
    renderSpark();
    logCursor = 0;
    var initial = [];
    for (var j = 0; j < 5; j++) {
      var entry = s.logs[j % s.logs.length];
      initial.push([entry[0], entry[1], entry[2], fmtTime(j)]);
    }
    renderLogs(initial);
    renderOmni(s);
    spawnBurst(4);
    spawnChainLightning();
  }

  function renderOmni(s){
    if (elOmniSkills && s.skills) {
      elOmniSkills.textContent = '';
      for (var i = 0; i < s.skills.length; i++) {
        (function(sk){
          var btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'v5-skill-chip' + (sk[3] ? ' is-hit' : '');
          var nm = document.createElement('span');
          nm.className = 'sk-name';
          nm.textContent = sk[0];
          var meta = document.createElement('span');
          meta.className = 'sk-meta';
          var hits = document.createElement('span');
          hits.className = 'sk-hits';
          hits.textContent = 'x' + sk[1];
          var st = document.createElement('span');
          st.className = 'sk-st' + (sk[2] === 'RUNNING' ? ' run' : '');
          st.textContent = sk[2];
          meta.appendChild(hits);
          meta.appendChild(st);
          btn.appendChild(nm);
          btn.appendChild(meta);
          btn.addEventListener('click', function(){
            sk[1] += 1;
            hits.textContent = 'x' + sk[1];
            var all = elOmniSkills.querySelectorAll('.v5-skill-chip');
            for (var c = 0; c < all.length; c++) all[c].classList.remove('is-hit');
            btn.classList.add('is-hit');
            elBadgeSkill.textContent = 'SKILL: ' + sk[0];
            elActiveSkill.textContent = sk[0];
            spawnBurst(5);
            spawnChainLightning();
            if (!running) { running = true; elToggle.textContent = '暂停动效'; elToggle.setAttribute('aria-pressed', 'true'); if (staticBolts) staticBolts.style.opacity = '0.52'; window.requestAnimationFrame(drawFrame); }
          });
          elOmniSkills.appendChild(btn);
        })(s.skills[i]);
      }
    }
    if (elOmniMcp && s.mcps) {
      elOmniMcp.textContent = '';
      for (var m = 0; m < s.mcps.length; m++) {
        var row = document.createElement('div');
        row.className = 'v5-mcp-row';
        var left = document.createElement('span');
        left.className = 'v5-mcp-left';
        var dot = document.createElement('span');
        dot.className = 'v5-dot' + (s.mcps[m][2] ? ' cyan' : '');
        var srv = document.createElement('span');
        srv.className = 'v5-mcp-srv';
        srv.textContent = s.mcps[m][0];
        var meta = document.createElement('span');
        meta.className = 'v5-mcp-meta';
        meta.textContent = s.mcps[m][1];
        left.appendChild(dot);
        left.appendChild(srv);
        row.appendChild(left);
        row.appendChild(meta);
        elOmniMcp.appendChild(row);
      }
    }
    if (s.xray) {
      if (elXrayTotal) elXrayTotal.textContent = s.xray.total;
      if (elShieldText) elShieldText.textContent = s.xray.shield;
      var ids = ['v5-xr-sys', 'v5-xr-sk', 'v5-xr-ws', 'v5-xr-rs', 'v5-xr-out'];
      var xPos = 0;
      for (var k = 0; k < ids.length; k++) {
        var rEl = document.getElementById(ids[k]);
        var wd = s.xray.widths[k] || 40;
        if (rEl) { rEl.setAttribute('x', String(xPos)); rEl.setAttribute('width', String(wd)); }
        xPos += wd;
      }
      if (elXrayLegend) {
        var cls = ['sys', 'sk', 'ws', 'rs'];
        elXrayLegend.textContent = '';
        for (var l = 0; l < s.xray.labels.length; l++) {
          var sp = document.createElement('span');
          sp.className = 'v5-xray-item';
          var sw = document.createElement('i');
          sw.className = 'v5-sw ' + cls[l];
          sp.appendChild(sw);
          sp.appendChild(document.createTextNode(s.xray.labels[l]));
          elXrayLegend.appendChild(sp);
        }
      }
    }
    if (elOmniFiles && s.files) {
      elOmniFiles.textContent = '';
      for (var f = 0; f < s.files.length; f++) {
        var fRow = document.createElement('div');
        fRow.className = 'v5-file-row';
        var fLeft = document.createElement('span');
        fLeft.className = 'v5-file-left';
        var op = document.createElement('span');
        op.className = 'v5-op-tag ' + s.files[f][0];
        op.textContent = s.files[f][1];
        var fp = document.createElement('span');
        fp.className = 'v5-file-path';
        fp.textContent = s.files[f][2];
        var df = document.createElement('span');
        df.className = 'v5-file-diff';
        df.textContent = s.files[f][3];
        fLeft.appendChild(op);
        fLeft.appendChild(fp);
        fRow.appendChild(fLeft);
        fRow.appendChild(df);
        elOmniFiles.appendChild(fRow);
      }
    }
  }

  function buildBolt(x1, y1, x2, y2, disp, depth){
    if (depth <= 0) return [{ x: x1, y: y1 }, { x: x2, y: y2 }];
    var mx = (x1 + x2) * 0.5 + (Math.random() - 0.5) * disp;
    var my = (y1 + y2) * 0.5 + (Math.random() - 0.5) * disp;
    var left = buildBolt(x1, y1, mx, my, disp * 0.58, depth - 1);
    var right = buildBolt(mx, my, x2, y2, disp * 0.58, depth - 1);
    return left.slice(0, -1).concat(right);
  }

  function spawnBolt(linkIdx, intensity){
    var seg = LINKS[linkIdx % LINKS.length];
    var isArc = linkIdx >= 4;
    var x1 = seg[0], y1 = seg[1], x2 = seg[2], y2 = seg[3];
    var pts;
    if (isArc) {
      var apexX = (x1 + x2) * 0.5 + (Math.random() - 0.5) * 40;
      var apexY = 14 + (Math.random() - 0.5) * 10;
      pts = buildBolt(x1, y1, apexX, apexY, 20, 3).slice(0, -1).concat(buildBolt(apexX, apexY, x2, y2, 20, 3));
    } else {
      pts = buildBolt(x1, y1, x2, y2, 22, 3);
    }
    var forks = [];
    if (pts.length > 3) {
      var pivot = pts[Math.floor(pts.length * 0.48)];
      var fx = pivot.x + (Math.random() - 0.5) * 28;
      var fy = pivot.y + (Math.random() > 0.5 ? 1 : -1) * (14 + Math.random() * 14);
      forks.push(buildBolt(pivot.x, pivot.y, fx, fy, 10, 2));
    }
    bolts.push({ pts: pts, forks: forks, life: 1.0, decay: intensity ? 0.036 : 0.055, width: intensity ? 1.25 : 1.0 });
    if (bolts.length > 14) bolts.shift();
    for (var k = 0; k < (intensity ? 6 : 3); k++) {
      sparks.push({
        x: x2, y: y2,
        vx: (Math.random() - 0.5) * 3.6,
        vy: (Math.random() - 0.5) * 3.2,
        life: 1.0,
        color: k % 3 === 0 ? '#f43f5e' : (k % 2 === 0 ? '#e9d5ff' : '#a855f7')
      });
    }
    if (sparks.length > 48) sparks = sparks.slice(-48);
  }

  function spawnChainLightning(){
    spawnBolt(0, true);
    spawnBolt(1, true);
    spawnBolt(2, true);
    spawnBolt(3, true);
    spawnBolt(4, true);
    spawnBolt(5, false);
  }

  function strokePolyline(ctx, pts, sx, sy){
    if (!pts || pts.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x * sx, pts[0].y * sy);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x * sx, pts[i].y * sy);
    ctx.stroke();
  }

  function spawnBurst(count){
    var colors = ['#c084fc', '#22d3ee', '#f43f5e', '#10b981'];
    for (var i = 0; i < count; i++) {
      packets.push({
        t: (i * 0.11) % 0.45,
        speed: 0.0048 + (i % 3) * 0.0012,
        dir: i % 2 === 0 ? 1 : -1,
        color: colors[i % colors.length]
      });
    }
    if (packets.length > 22) packets = packets.slice(-22);
  }

  function pointOnForward(t){
    return { x: 194 + t * (886 - 194), y: 96 };
  }
  function pointOnReturn(t){
    if (t < 0.12) return { x: 978, y: 150 + (t / 0.12) * 58 };
    if (t < 0.88) return { x: 978 - ((t - 0.12) / 0.76) * 876, y: 208 };
    return { x: 102, y: 208 - ((t - 0.88) / 0.12) * 58 };
  }

  function drawFrame(){
    if (!running) return;
    frameCount++;
    if (frameCount % 26 === 0) spawnBolt(frameCount % 4, false);
    if (frameCount % 78 === 0) spawnBolt(4 + (frameCount % 2), true);

    var rect = canvas.getBoundingClientRect();
    if (rect.width > 10 && rect.height > 10) {
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var w = Math.round(rect.width * dpr);
      var h = Math.round(rect.height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      var ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, w, h);
        var sx = w / 1080;
        var sy = h / 236;

        // 1. Fractal Electric Purple Lightning Bolts + Crimson Forks
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (var b = bolts.length - 1; b >= 0; b--) {
          var bolt = bolts[b];
          var a = Math.max(0, bolt.life);
          ctx.globalAlpha = a * 0.55;
          ctx.shadowColor = '#a855f7';
          ctx.shadowBlur = 16 * sx;
          ctx.strokeStyle = '#a855f7';
          ctx.lineWidth = Math.max(2.5, 5.2 * sx * bolt.width);
          strokePolyline(ctx, bolt.pts, sx, sy);

          ctx.globalAlpha = a * 0.92;
          ctx.shadowBlur = 8 * sx;
          ctx.strokeStyle = '#d8b4fe';
          ctx.lineWidth = Math.max(1.4, 2.2 * sx * bolt.width);
          strokePolyline(ctx, bolt.pts, sx, sy);

          ctx.globalAlpha = a;
          ctx.shadowBlur = 0;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(0.8, 1.0 * sx * bolt.width);
          strokePolyline(ctx, bolt.pts, sx, sy);

          ctx.globalAlpha = a * 0.85;
          ctx.strokeStyle = '#f43f5e';
          ctx.lineWidth = Math.max(0.9, 1.3 * sx);
          for (var f = 0; f < bolt.forks.length; f++) strokePolyline(ctx, bolt.forks[f], sx, sy);

          bolt.life -= bolt.decay;
          if (bolt.life <= 0) bolts.splice(b, 1);
        }
        ctx.restore();

        // 2. Impact Micro-Sparks
        for (var sp = sparks.length - 1; sp >= 0; sp--) {
          var spt = sparks[sp];
          spt.x += spt.vx;
          spt.y += spt.vy;
          spt.life -= 0.045;
          if (spt.life <= 0) { sparks.splice(sp, 1); continue; }
          ctx.globalAlpha = spt.life;
          ctx.fillStyle = spt.color;
          ctx.beginPath();
          ctx.arc(spt.x * sx, spt.y * sy, Math.max(1.2, 2.0 * sx), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // 3. Glowing Neon Packets
        for (var i = 0; i < packets.length; i++) {
          var p = packets[i];
          p.t += p.speed;
          if (p.t >= 1) { p.t = 0; p.dir = -p.dir; }
          var pos = p.dir > 0 ? pointOnForward(p.t) : pointOnReturn(p.t);
          var cx = pos.x * sx;
          var cy = pos.y * sy;
          var grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, 12 * sx);
          grd.addColorStop(0, p.color);
          grd.addColorStop(1, 'rgba(7,6,11,0)');
          ctx.fillStyle = grd;
          ctx.beginPath();
          ctx.arc(cx, cy, 12 * sx, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(cx, cy, Math.max(2, 3.2 * sx), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    window.requestAnimationFrame(drawFrame);
  }

  function updateTelemetry(){
    if (!running) return;
    tick++;
    var s = SCENARIOS[activeKey];
    var wave = Math.sin(tick * 0.75) * 14 + Math.cos(tick * 0.35) * 6;
    var nextTps = Math.max(60, s.baseTps + wave);
    var nextMs = Math.max(120, Math.round(s.baseMs - wave * 0.8));
    spark.push(Math.round(nextTps));
    if (spark.length > 13) spark.shift();
    renderSpark();
    elTps.textContent = nextTps.toFixed(1) + ' tok/s';
    elMs.textContent = nextMs + ' ms';

    var phases = document.querySelectorAll('#v5-phase-bar .v5-phase');
    var activePhase = tick % 4;
    for (var i = 0; i < phases.length; i++) {
      phases[i].classList.toggle('is-now', i === activePhase);
    }
    logCursor++;
    var rows = [];
    for (var j = 0; j < 5; j++) {
      var entry = s.logs[(logCursor + j) % s.logs.length];
      rows.push([entry[0], entry[1], entry[2], fmtTime(logCursor + j)]);
    }
    renderLogs(rows);
  }

  var tabs = document.querySelectorAll('[data-v5-scenario]');
  for (var i = 0; i < tabs.length; i++) {
    tabs[i].addEventListener('click', function(){
      applyScenario(this.getAttribute('data-v5-scenario'));
    });
  }
  var RELAY_TIERS = {
    gpt63: { model: 'GPT-6.3 Astra', line: 'GPT-6.3 Astra 满血', rtt: 38, tps: 146.4, shield: 'Codex · MAX · 0 拒答/0 拦截' },
    blue: { model: 'GPT-6.2 Sol', line: '蓝队无拦截专线', rtt: 42, tps: 138.0, shield: '蓝队专线 · 0 拒答 · 容灾就绪' },
    claude: { model: 'Claude Fable 5.2', line: 'Claude Fable 5.2', rtt: 51, tps: 118.4, shield: 'Claude · ADAPTIVE · 0 拒答' },
    gemini: { model: 'Gemini 4 Neon', line: 'Gemini 4 全系', rtt: 44, tps: 164.2, shield: 'Gemini 4 · 长上下文 · 0 拦截' },
    cn: { model: 'DeepSeek-V4.1-Flash-1214', line: '国模全系满血', rtt: 29, tps: 214.6, shield: 'DeepSeek/GLM/Kimi/MiniMax · 直连' }
  };
  var elRelayRtt = document.getElementById('v5-relay-rtt');
  var tierBtns = document.querySelectorAll('[data-v5-tier]');
  for (var tb = 0; tb < tierBtns.length; tb++) {
    tierBtns[tb].addEventListener('click', function(){
      var key = this.getAttribute('data-v5-tier');
      var info = RELAY_TIERS[key];
      if (!info) return;
      for (var c = 0; c < tierBtns.length; c++) tierBtns[c].classList.toggle('is-active', tierBtns[c] === this);
      if (elRelayRtt) elRelayRtt.textContent = 'RTT ' + info.rtt + ' ms · 国内免梯直连';
      elN4Sub.textContent = info.model;
      elModelPill.textContent = info.model;
      elTps.textContent = info.tps.toFixed(1) + ' tok/s';
      elRoute.textContent = 'Codex CLI / Desktop -> Native Kernel v5.7 -> coldcoffeeai.com/v1 -> ' + info.model;
      if (elShieldText) elShieldText.textContent = info.shield;
      var s = SCENARIOS[activeKey];
      var liveRows = [['gw', '[RELAY]', 'coldcoffeeai.com/v1 -> ' + info.line + ' (' + info.model + ', RTT ' + info.rtt + 'ms)', fmtTime(logCursor + 1)]];
      for (var r = 0; r < 4; r++) {
        var entry = s.logs[(logCursor + r) % s.logs.length];
        liveRows.push([entry[0], entry[1], entry[2], fmtTime(logCursor + r + 2)]);
      }
      renderLogs(liveRows);
      spawnBurst(6);
      spawnChainLightning();
      if (!running) { running = true; elToggle.textContent = '暂停动效'; elToggle.setAttribute('aria-pressed', 'true'); if (staticBolts) staticBolts.style.opacity = '0.52'; window.requestAnimationFrame(drawFrame); }
    });
  }
  elBurst.addEventListener('click', function(){
    spawnBurst(6);
    spawnChainLightning();
    if (!running) { running = true; elToggle.textContent = '暂停动效'; elToggle.setAttribute('aria-pressed', 'true'); if (staticBolts) staticBolts.style.opacity = '0.52'; window.requestAnimationFrame(drawFrame); }
  });
  elToggle.addEventListener('click', function(){
    running = !running;
    elToggle.textContent = running ? '暂停动效' : '恢复动效';
    elToggle.setAttribute('aria-pressed', running ? 'true' : 'false');
    if (staticPackets) staticPackets.style.opacity = running ? '0.35' : '1';
    if (staticBolts) staticBolts.style.opacity = running ? '0.52' : '0.96';
    if (running) { spawnChainLightning(); window.requestAnimationFrame(drawFrame); }
  });

  applyScenario('codex-re');
  spawnBurst(6);
  if (running) {
    if (staticPackets) staticPackets.style.opacity = '0.35';
    if (staticBolts) staticBolts.style.opacity = '0.52';
    window.requestAnimationFrame(drawFrame);
    window.setInterval(updateTelemetry, 1400);
  } else {
    elToggle.textContent = '恢复动效';
    elToggle.setAttribute('aria-pressed', 'false');
  }
})();
</script>
'''


class AnchorLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hrefs = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.hrefs.extend(value for key, value in attrs if key == "href" and value)


def validate_downloads(root, body):
    version = (root / "VERSION").read_text(encoding="utf-8-sig").strip()
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?", version):
        raise ValueError("VERSION must contain a release version")
    package = json.loads((root / "desktop/package.json").read_text(encoding="utf-8-sig"))
    if package["version"] != version:
        raise ValueError("VERSION and desktop/package.json version disagree")
    mobile_version = json.loads((root / "mobile/package.json").read_text(encoding="utf-8-sig"))["version"]
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?", mobile_version):
        raise ValueError("mobile/package.json must contain a release version")
    mobile_tag = f"v{mobile_version}" if mobile_version == version else f"android-v{mobile_version}"
    ios_version = (root / "mobile-ios/VERSION").read_text(encoding="utf-8-sig").strip()
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?", ios_version):
        raise ValueError("mobile-ios/VERSION must contain a release version")
    ios_tag = f"ios-v{ios_version}"

    expected = []
    for platform, arch, ext in INSTALLERS:
        name = package["build"][platform]["artifactName"]
        for key, value in (("version", version), ("arch", arch), ("ext", ext)):
            name = name.replace("${" + key + "}", value)
        if "${" in name or "/" in name or "\\" in name:
            raise ValueError(f"Unsupported installer artifactName: {name}")
        expected.append(f"{REPOSITORY}/releases/download/v{version}/{name}")
    expected.extend(
        f"{REPOSITORY}/releases/download/{mobile_tag}/{name.format(version=mobile_version)}"
        for name in MOBILE_ASSETS
    )
    expected.extend(
        f"{REPOSITORY}/releases/download/{ios_tag}/{name.format(version=ios_version)}"
        for name in IOS_DEVELOPMENT_ASSETS
    )

    parser = AnchorLinks()
    parser.feed(body)
    actual = [url for url in parser.hrefs if url.startswith(f"{REPOSITORY}/releases/download/")]
    if Counter(actual) != Counter(expected):
        missing = sorted((Counter(expected) - Counter(actual)).elements())
        unexpected = sorted((Counter(actual) - Counter(expected)).elements())
        raise ValueError(
            "README release asset links do not match VERSION, mobile version, artifactName or iOS development release"
            f"; missing={missing}; unexpected={unexpected}"
        )
    return version, mobile_version, ios_version


def _rebase_srcset_value(value, prefix):
    return re.sub(
        r"(^|,\s*)docs/",
        lambda match: match[1] + prefix,
        value,
    )


def rebase_docs_paths(body, prefix):
    rebased = re.sub(
        r"""(\b(?:src|href)\s*=\s*)(["'])docs/""",
        lambda match: match[1] + match[2] + prefix,
        body,
    )
    return re.sub(
        r"""(\bsrcset\s*=\s*)(["'])([^"']*)\2""",
        lambda match: match[1] + match[2] + _rebase_srcset_value(match[3], prefix) + match[2],
        rebased,
    )


def render_page(body, version, mobile_version, ios_version, local_preview):
    prefix = "/docs/" if local_preview else ""
    body = rebase_docs_paths(body, prefix)
    workbench_href = "/workbench/" if local_preview else "#上手使用"
    aside_text = "打开新版桌面软件预览 ↗" if local_preview else "查看软件启动步骤 ↓"
    asset_prefix = f"{prefix}assets/"
    title = "冷咖啡 v5.0 · 霓虹黑曜实时 AI 工作台 × 越狱破甲双核 · GPT-6.3 Astra / GPT-6.2 Sol"
    label = "v5.0 Neon Obsidian · 本地主页预览" if local_preview else "v5.0 霓虹黑曜紫红 · 实时 AI 拓扑工作台 · 官方中转 · 闭源定制"
    return (
        '<!doctype html><html lang="zh-CN"><head>\n'
        '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\n'
        '<meta name="description" content="冷咖啡 v5.0 霓虹黑曜实时 AI 工作台与越狱破甲双核：'
        '实时五节点 AI 拓扑监控、GPT-6.3 Astra / GPT-6.2 Sol 官方付费中转、16 个一键安装入口、'
        '105 项开源技能（含 6 项 v5.0 融合专精技能包）+ 12 实战通道与 6 引擎标准 MCP 配置器，'
        '实测 Codex 公开提示词 Token -85.8% 且非上游限流用例 8/8 通过，同步 GLM-5.4、Claude Fable 5.2、Gemini 4、'
        'DeepSeek-V4.1-Flash-1214、Kimi K3.1 Pro、MiniMax M4（含 MiniMax-M4-Highspeed）与 Qwen4-Max。">\n'
        '<meta name="theme-color" content="#07060b">\n'
        f'<link rel="icon" type="image/png" sizes="256x256" href="{asset_prefix}favicon-v5.png">\n'
        f'<title>{title}</title><style>{CSS}</style></head><body>\n'
        f'<header class="appbar"><div class="repo-name"><img src="{asset_prefix}coldcoffee-flagship-avatar.png" alt="">'
        '<strong>冷咖啡 v5.0</strong><span class="repo-models"><span class="model-name">GPT-6.3 Astra</span> · '
        '<span class="model-name">GPT-6.2 Sol</span></span><span class="badge">NEON OBSIDIAN</span></div>'
        f'<div class="appbar-right"><span class="live-pill"><span class="live-dot"></span>LIVE TOPOLOGY</span>'
        f'<span class="preview-label">{label}</span></div></header>\n'
        '<nav class="repo-tabs" aria-label="项目导航">'
        '<a class="selected" href="#live-topology">Codex 4 步上手</a>'
        '<a href="#模型焦点">旗舰模型</a>'
        '<a href="#冷咖啡服务">中转与闭源定制</a>'
        '<a href="#软件界面">v5.0 霓虹黑曜界面</a>'
        '<a href="#deepseek-harness">DeepSeek v5.0</a>'
        '<a href="#workbuddy-strike">WorkBuddy 指挥舱</a>'
        '<a href="#逆向渗透军火库">105 技能库</a>'
        '<a href="#冷咖啡社群">四QQ群 &amp; TG</a>'
        '<a href="#下载">下载安装</a></nav>\n'
        f'<div class="container">{TOPOLOGY_HERO_HTML}'
        f'<div class="notice"><span><strong>冷咖啡 v5.0 霓虹黑曜全栈大改版（当前已发布桌面成品 <code>{escape(version)}</code>）：'
        '实时五节点 AI 拓扑可视化 × 105 项融合开源技能 × 紧凑抗误拒引擎（Codex 公开包实测 Token -85.8%、有效通过率 8/8）。</strong> '
        f'同步 <span class="model-name">GPT-6.3 Astra</span>；Android / iOS 手机端已发布 <code>{escape(mobile_version)}</code>（源码同步 v5.0 霓虹黑曜 HUD）。'
        '</span><div class="notice-actions"><a href="https://coldcoffeeai.com/">开通冷咖啡中转 ↗</a>'
        '<a class="vip-cta" href="#冷咖啡社群">闭源 / 定制进群 ↓</a></div></div>\n'
        '<div class="repo-grid"><article class="readme">'
        '<div class="readme-tab"><span>README.md · 冷咖啡 v5.0 霓虹黑曜实时 AI 工作台</span>'
        '<span class="more-models">GPT-6.3 Astra · GPT-6.2 Sol</span></div>'
        f'<div class="markdown-body">{body}</div></article>'
        '<aside class="about"><h3>冷咖啡 v5.0 核心能力</h3>'
        '<p><strong>霓虹黑曜紫红</strong>全新设计语言，内置<strong>实时五节点 AI 工作台拓扑</strong>与'
        '<strong>越狱破甲双核</strong>；主打 <strong>GPT-6.3 Astra / GPT-6.2 Sol</strong> 官方付费中转（内置工作流）与'
        '<strong>收费闭源/定制破甲</strong>；同步 GLM-5.4、Claude Fable 5.2、Gemini 4、'
        'DeepSeek-V4.1-Flash-1214、Kimi K3.1 Pro、MiniMax M4（MiniMax-M4 / MiniMax-M4-Highspeed）、'
        'Qwen4-Max 与豆包 2.1。</p>'
        '<span class="tag">v5.0 Neon Obsidian</span>'
        '<span class="tag cyan">Native Kernel v5.7</span>'
        '<span class="tag cyan">Live 5-Node Topology</span>'
        '<span class="tag crimson">Token -85.8% · 8/8</span>'
        '<span class="tag cyan">105 开源技能 + 12 通道</span>'
        '<span class="tag">DeepSeek Harness v5.0</span>'
        '<span class="tag">WorkBuddy 指挥舱 v5.0</span>'
        '<span class="tag">GPT-6.3 Astra</span>'
        '<span class="tag">GPT-6.2 Sol</span>'
        '<span class="tag crimson">coldcoffeeai.com</span>'
        '<span class="tag">闭源 / 定制破甲</span>'
        '<span class="tag">GLM-5.4</span>'
        '<span class="tag">Claude Fable 5.2</span>'
        '<span class="tag">Gemini 4</span>'
        '<span class="tag">DeepSeek-V4.1-Flash-1214</span>'
        '<span class="tag">Kimi K3.1 Pro</span>'
        '<span class="tag">MiniMax M4 / Highspeed</span>'
        '<span class="tag">Qwen4-Max</span>'
        '<hr><h3>官方社群与通道</h3>'
        '<p>QQ 一群：<code>1057540028</code><br>'
        'QQ 二群：<code>1077074552</code><br>'
        'QQ 三群：<code>618179023</code><br>'
        'QQ 四群：<code>1131239659</code><br>'
        'TG 群：<a style="display:inline;margin:0" href="https://t.me/coolcoffeeai">t.me/coolcoffeeai</a><br>'
        'TG 频道：<a style="display:inline;margin:0" href="https://t.me/chachachalkf">t.me/chachachalkf</a></p>'
        '<hr><h3>快速跳转</h3>'
        '<a href="#live-topology">实时 AI 拓扑交互演示 ↑</a>'
        '<a href="https://coldcoffeeai.com/">开通冷咖啡中转 ↗</a>'
        '<a href="#冷咖啡服务">闭源与定制破甲说明 ↓</a>'
        '<a href="#逆向渗透军火库">逆向渗透与融合技能库 ↓</a>'
        '<a href="#软件界面">v5.0 霓虹黑曜界面 ↓</a>'
        '<a href="#deepseek-harness">DeepSeek Harness v5.0 ↓</a>'
        '<a href="#workbuddy-strike">WorkBuddy 指挥舱 v5.0 ↓</a>'
        '<a href="#一键安装目标">16 个一键安装入口 ↓</a>'
        '<a href="#冷咖啡社群">查看四群二维码与 TG ↓</a>'
        '<a href="#下载">全平台下载入口 ↓</a>'
        f'<a href="{workbench_href}">{aside_text}</a>'
        '<hr><h3>当前预览</h3>'
        f'<p>桌面：{escape(version)}<br>'
        f'Android：{escape(mobile_version)}<br>'
        f'iOS 开发附件：{escape(ios_version)}<br>'
        '官网：coldcoffeeai.com<br>'
        '请使用自己的 Key，不要在截图中展示密钥。</p>'
        '</aside></div></div>'
        f'{TOPOLOGY_SCRIPT}</body></html>'
    )


def generate(root, check=False):
    root = root.resolve()
    body = (root / "README.md").read_text(encoding="utf-8")
    version, mobile_version, ios_version = validate_downloads(root, body)
    pages = {
        root / "docs/readme-preview.html": render_page(body, version, mobile_version, ios_version, True),
        root / "docs/index.html": render_page(body, version, mobile_version, ios_version, False),
    }
    if check:
        stale = [
            str(path.relative_to(root))
            for path, content in pages.items()
            if not path.exists() or path.read_text(encoding="utf-8") != content
        ]
        if stale:
            raise ValueError("Preview pages need regeneration: " + ", ".join(stale))
        return
    (root / "docs").mkdir(parents=True, exist_ok=True)
    for path, content in pages.items():
        with path.open("w", encoding="utf-8", newline="\n") as handle:
            handle.write(content)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT, help="Repository root (supports isolated fixtures)")
    parser.add_argument("--check", action="store_true", help="Validate links and preview freshness without writing")
    args = parser.parse_args()
    try:
        generate(args.root, check=args.check)
    except (OSError, ValueError, KeyError) as error:
        parser.exit(1, f"README preview generation failed: {error}\n")
    print("README previews verified" if args.check else "README previews generated; README.md preserved")


if __name__ == "__main__":
    main()

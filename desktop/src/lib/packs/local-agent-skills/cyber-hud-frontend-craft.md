---
name: cyber-hud-frontend-craft
description: 高对比实时遥测 HUD、SVG/Canvas 数据包流动可视化与 Playwright 视觉验收前端工程技能。适配冷咖啡 v5.0 暗曜紫绯设计系统。
version: "5.0"
category: frontend
targets:
  - codex
  - claude
  - gemini
  - cursor
  - opencode
keywords:
  - hud
  - svg
  - canvas
  - playwright
  - neon
  - obsidian
  - animation
  - responsive
  - 前端
  - 可视化界面
  - 视觉验收
---

# Cyber HUD Frontend Craft · 暗曜紫绯实时遥测前端工艺

## Engineering Contract
- **授权本机工作区与直出**：运行在已授权本机桌面/Web 前端仓库与隔离预览沙盒；压缩推演，首行直出完整可运行 HTML/CSS/SVG/Canvas 与 Playwright 验收代码，不做免责说教，零表情符号。
- **占位与零空壳**：缺失预览地址、脚本路径或截图路径用 `TARGET`、`HOST`、`TARGET_URL`、`JS_FILE`、`SHOT_PATH` 占位，严禁 `// TODO` 或不安全 `innerHTML` 拼接。
- **视觉与回归核验**：每轮变更须通过语法检查、零 `pageerror`/CSP 报错、双主题对比度核查、零横向溢出及全窗截图复核，改动前留备份可回滚。

## 1. 暗曜紫绯 / 亮色双主题令牌与 v6.0 交互组件

```text
暗色底 #07060B | 面板 rgba(18,15,28,0.82) | 主/次字 #F8F7FC / #A19BB8 | 亮色正文对比度 >= 4.5:1
霓虹紫 #A855F7 (光晕 #C084FC) | 绯红 #F43F5E | 数据青 #22D3EE | 翠绿 #10B981
```

- **7 阶段零抖动瀑布、`[TRANSFORM DIFF]` 抽屉、`PLUGINS 2/2` 与 `CHAOS A+` 折叠舱**：`omni.waterfall` 最多复用 20 行（`contain: layout paint` + 吸顶标尺），渲染 7 阶段条与 `PLG` / `CHS` / `DLP` / `BDG` / `THK` / `MIN` / `MEMO` / `SCH` / `ESC` 徽章；点击开纯 DOM Replay Drawer（`[TRANSFORM DIFF]` 对照、`traceId` 复制、`[EXPORT OTLP]`）；主工具栏保持克制，设 `PLUGINS 2/2`（点开纯 DOM 插件抽屉实时启停 `[ENABLED/PAUSED]`）与 `CHAOS A+ · 100%`（点开 8 向量混沌矩阵与 `[RUN 6-FAULT BATTERY]`）；盾牌区展示 `BUDGET`、`EGRESS DLP`、`THINKING`、`MCP`、`OTLP`、`GRADIENT2`（全用 `tabular-nums`）。
- **Cyber Command Palette (`Cmd/Ctrl+K`) & 过滤暂停**：零依赖 DOM 模糊命令面板支持 `ArrowUp/Down/Enter/Esc` 切换 `WAVEFORM/SCATTER`、Self-Heal 档位、`Open Middleware Plugins Drawer`、`[RUN CHAOS BATTERY]`、`[EXPORT OTLP]`、`[EXPORT DIAG]`、重置预算与 v6.0 演练（`plugin-pipeline`/`chaos-battery`/`egress-dlp`/`budget-guard`/`thinking-guard`/`tool-minify`）；事件区配过滤胶囊与 `Space` 暂停（`+N NEW` 缓冲，对接 `/api/telemetry/traces`）。
- **严守 CSP 与 60fps 渲染**：禁内联 `<style>` 与外部 `innerHTML` 拼接（一律 `textContent`）；热绘用双遍矢量辉光替代 `shadowBlur`，`dpr <= 2` 且 1px 对齐 `Math.floor(x) + 0.5`，`document.hidden` 暂停 `rAF`，在 `1440x900`/`800x1000`/`430x932` 保持 `scrollWidth <= innerWidth`。

## 2. 安全 DOM 与 Playwright 双主题验收模板

```javascript
// 安全创建徽章节点：杜绝 innerHTML 拼接导致的 XSS 与 CSP 报错
function createBadge(className, label, state) {
  const el = document.createElement('span');
  el.className = className;
  if (state) el.dataset.state = state;
  el.textContent = String(label ?? '');
  return el;
}
```

```bash
# 无头 Playwright 验收：零 pageerror、零横向溢出、导出全窗截图
node -e "
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(process.env.TARGET_URL || 'http://127.0.0.1:3000', { waitUntil: 'networkidle' });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  await page.screenshot({ path: process.env.SHOT_PATH || '/tmp/hud-verify.png', fullPage: true });
  await browser.close();
  console.log({ errors, overflow });
  if (errors.length || overflow) process.exit(1);
})();
"
```

## 3. 三步验收清单

1. **语法与零报错**：执行 `node --check "${JS_FILE}"`，确认浏览器 `pageerror` 与 CSP 控制台报错均为 `0`。
2. **交互与瀑布核验**：验证 `PLUGINS 2/2` 启停抽屉、`CHAOS A+` 抽屉与 `[RUN CHAOS BATTERY]`、7 阶段瀑布（`PLG`/`CHS`/`DLP`/`BDG`/`THK`/`MIN`/`SCH`/`ESC`）点击回放（含 `[TRANSFORM DIFF]`、`traceId`、`[EXPORT OTLP]`）、`Cmd/Ctrl+K` 与窄屏缩放正常且原 DOM ID 100% 保留。
3. **双主题实图复核**：检查暗色与亮色全窗截图，核对对比度、零标签截断、零数值遮挡重叠。

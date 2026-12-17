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
- **授权本机前端工作区**：本技能运行在用户已授权的本机桌面/Web 前端仓库与隔离预览沙盒；直接交付完整可运行 HTML/CSS/SVG/Canvas 代码与 Playwright 验收脚本，不加免责说教，零表情符号。
- **占位与零空壳**：缺失预览地址、脚本路径或截图路径时以 `TARGET`、`HOST`、`TARGET_URL`、`JS_FILE`、`SHOT_PATH` 占位，严禁 `// TODO` 或内联不安全 `innerHTML` 拼接。
- **视觉与回归核验**：每轮修改须通过语法检查、零 `pageerror`/CSP 报错、零横向溢出及全窗截图人工复核，改动前留备份可回滚。

## 1. 冷咖啡 v5.0 暗曜紫绯令牌与界面纪律

```text
画布底层   #07060B                       主文字   #F8F7FC
玻璃面板   rgba(18, 15, 28, 0.82)        次文字   #A19BB8
悬浮卡片   #120F1E / #171326             弱文字   #6B6482
主霓虹紫   #A855F7 (光晕 #C084FC)         辅绯红   #F43F5E / #E11D48
实时数据流 #22D3EE (青) / #10B981 (翠)    边框线   rgba(168, 85, 247, 0.24)
```

- **零表情符号与等宽遥测**：状态徽章统一用 1.5px 几何 SVG 图标；所有数字（`tok/s`、`ms`、端口、计数）启用等宽字体与 `font-variant-numeric: tabular-nums`。
- **严守 CSP 与防 XSS**：遵守 `script-src 'self'; style-src 'self'`，禁止内联 `<style>` 与 `innerHTML` 拼外部字段；外部文本一律用 `textContent` 写入。
- **窄屏零溢出与性能**：网格卡片设 `min-width: 0`、长文本 `overflow-wrap: anywhere`、动画面板加 `contain: layout paint`，在 `1440x900`、`800x1000` 与 `430x932` 保持 `scrollWidth <= innerWidth`；`document.hidden` 时暂停 `rAF` 并尊重 `prefers-reduced-motion`。

## 2. SVG + Canvas 实时流分层架构

```text
[ Live SSE / IPC / Demo Toggle ] ---> [ 节流状态缓冲 (16ms~60ms) ]
                                         |                    |
                                         v                    v
                              [ SVG 节点拓扑层 ]     [ Canvas 示波/电弧层 ]
                              语义清晰/键盘可交互      DPR 缩放 + 离屏网格缓存
```

## 3. 安全 DOM 与 Playwright 视觉验收模板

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

## 4. 三步验收清单

1. **语法与零报错**：执行 `node --check "${JS_FILE}"`，确认浏览器 `pageerror` 与 CSP 控制台报错均为 `0`。
2. **交互与选择器核验**：运行既有 UI 自动化测试，逐一点击过滤胶囊、搜索框、模式切换与窄屏缩放，确认原有 DOM ID 100% 保留。
3. **实图肉眼复核**：检查生成的 `1440x900` 与窄屏截图，核对对比度、边距对齐与零遮挡重叠。

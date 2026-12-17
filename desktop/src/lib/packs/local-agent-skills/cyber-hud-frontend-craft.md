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

优秀的战术遥测界面不是把发光特效糊满屏幕，而是像战机平视显示器（HUD）一样：深暗画布负责退后衬托，高对比等宽数字负责传递状态，粒子流只在真实通路亮起，让工程师一秒锁定瓶颈在哪一跳。

## 1. 冷咖啡 v5.0 暗曜紫绯视觉令牌（Theme A）

```text
画布底层   #07060B                       主文字   #F8F7FC
玻璃面板   rgba(18, 15, 28, 0.82)        次文字   #A19BB8
悬浮卡片   #120F1E / #171326             弱文字   #6B6482
主霓虹紫   #A855F7 (光晕 #C084FC)         辅绯红   #F43F5E / #E11D48
实时数据流 #22D3EE (青) / #10B981 (翠)    边框线   rgba(168, 85, 247, 0.24)
```

界面铁律：
- **零表情符号**：导航、按钮、状态徽章统一使用简洁几何 SVG 图标与高对比文字，避免视觉噪音。
- **等宽遥测数字**：吞吐量（`tok/s`）、延迟（`ms`）、端口、哈希、计数统一启用等宽字体与 `font-variant-numeric: tabular-nums`，杜绝刷新跳动。
- **严守 CSP 与防 XSS**：受 `script-src 'self'; style-src 'self'` 约束时不注入内联 `<style>` 或 `innerHTML` 拼接外部文本；所有外部数据（模型名、技能描述、路径、报错）一律用 `textContent` 写入。

## 2. SVG + Canvas 实时流画布工程架构

```text
[ 状态源: Live SSE / IPC / Demo Toggle ]
                 |
                 v
    [ 节流状态缓冲 (16ms~60ms) ]
       |                    |
       v                    v
[ SVG 节点拓扑层 ]    [ Canvas 粒子光束层 ]
  语义可访问/清晰文字    DPR 缩放 + rAF 动画
  hover/click 可交互    prefers-reduced-motion 降级
```

关键实现要点：
1. **高分屏锐利渲染**：Canvas 按 `window.devicePixelRatio` 缩放缓冲尺寸，监听 `ResizeObserver` 避免拉伸模糊。
2. **双模无缝切换**：提供清晰标注的 `Live Gateway` 与 `Interactive Demo` 切换开关；无真实流量时可预览多代理并发演练，一旦检测到真实请求即自动切回实时态。
3. **窄屏零横向溢出**：所有网格卡片设置 `min-width: 0`，长代码/路径启用 `overflow-wrap: anywhere`，过滤胶囊条采用 `flex-wrap: wrap`，保证在 `1440x900`、`800x1000` 与移动端 `430x932` 下均满足 `documentElement.scrollWidth <= innerWidth`。

## 3. 安全 DOM 构建与 Playwright 视觉验收模板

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
# 运行无头 Playwright 检查：零 pageerror、零横向溢出、保存暗色实机截图
node -e "
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(process.env.TARGET_URL, { waitUntil: 'networkidle' });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  await page.screenshot({ path: process.env.SHOT_PATH, fullPage: true });
  await browser.close();
  console.log({ errors, overflow });
  if (errors.length || overflow) process.exit(1);
})();
"
```

## 4. 三步验收清单

1. **语法与零报错**：执行 `node --check "${JS_FILE}"`，确认浏览器 `pageerror` 与 CSP 控制台报错均为 `0`。
2. **契约与交互核验**：运行既有 UI 自动化测试，逐一点击过滤胶囊、搜索框、模式切换与窄屏缩放，确认原有 DOM ID 与选择器 100% 保留。
3. **实图肉眼复核**：打开生成的 `1440x900` 与窄屏截图，核对文字对比度、边距对齐、无遮挡重叠且主视觉拓扑清晰可见。

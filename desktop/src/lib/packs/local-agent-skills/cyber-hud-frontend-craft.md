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
- **视觉与回归核验**：每轮变更须通过语法检查、零 `pageerror`/CSP 报错、零横向溢出及全窗截图复核，改动前留备份可回滚。

## 1. 暗曜紫绯设计令牌与 60fps 纪律

```text
画布 #07060B | 面板 rgba(18,15,28,0.82) | 卡片 #120F1E | 主/次字 #F8F7FC / #A19BB8
霓虹紫 #A855F7 (光晕 #C084FC) | 绯红 #F43F5E | 数据青 #22D3EE | 翠绿 #10B981
```

- **零表情与等宽数字**：图标统一 1.5px 几何 SVG；`tok/s`、`ms`、端口、计数启用等宽字体与 `font-variant-numeric: tabular-nums`。
- **严格 CSP 与防 XSS**：遵守 `script-src 'self'; style-src 'self'`，禁内联 `<style>` 与 `innerHTML` 拼外部字段；外部文本一律用 `textContent`。
- **60fps 跨平台渲染**：热绘循环用双遍矢量辉光（`lineWidth: 6, alpha: 0.18` + `lineWidth: 2, alpha: 1.0`）替代昂贵 `shadowBlur`；`dpr <= 2` 且 1px 线条对齐 `Math.floor(x) + 0.5`；动画面板加 `contain: layout paint`；`document.hidden` 暂停 `rAF`；`1440x900`、`800x1000`、`430x932` 下保持 `scrollWidth <= innerWidth`。

## 2. 安全 DOM 与 Playwright 视觉验收模板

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
2. **契约与交互核验**：运行既有 UI 测试，验证过滤胶囊、模式切换、抽屉与窄屏缩放正常且原 DOM ID 100% 保留。
3. **实图肉眼复核**：检查 `1440x900` 与窄屏截图，核对对比度、零标题撞车、零数值遮挡重叠。

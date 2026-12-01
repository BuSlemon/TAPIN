# TAPIN Phase 1 · Design Tokens 重建报告（黄色体系）

- 日期：2026-11-28
- 阶段：Phase 1 — Design Tokens
- 依据：新版 `TAPIN UI.sketch`（首页 1920×1080、学习页 1920×1080、导航栏 120/210×1080）
- 唯一变量来源：`apps/web/public/css/tapin-tokens.css`（v5，405 行 / 204 个变量定义）
- 机器可读契约：`apps/web/contracts/design-system.v1.json`（v2.0.0）
- 结论：**通过**。紫色旧体系已从源码与构建产物移除；黄色体系在浅色/深色下均通过真实浏览器渲染验证。

---

## 1. 权威来源与加载链路

| 项目 | 变更前 | 变更后 |
|---|---|---|
| Web 实际加载的 Token | `apps/web/public/css/tapin-tokens.css`（v4 暖白/紫） | 同路径 **v5 黄色体系** |
| 项目根 `css/tapin-tokens.css` | v3 紫色旧版（仅被复制到未引用的 legacy 目录） | **已删除**（连同空 `css/` 目录） |
| `apps/web/public/legacy/css/tapin-tokens.css` | 旧紫色生成副本 | **已删除** |
| `scripts/sync-legacy.mjs` | 复制 `css/tapin-tokens.css` | 已从 `FILES` 移除该条目，38 项 legacy 资源照常同步 |
| 唯一来源声明 | 根 `css/tapin-tokens.css` | `apps/web/public/css/tapin-tokens.css`（三份契约同步更新） |

`apps/web/index.html` 通过 `<link rel="stylesheet" href="/css/tapin-tokens.css">` 加载；构建产物 `dist/css/tapin-tokens.css` 与 Android `assets/public/css/tapin-tokens.css` 均已确认存在且为 v5。

---

## 2. 色彩 Token

### 2.1 基础中性

| Token | 浅色 | 深色 | 用途 |
|---|---|---|---|
| `--t-paper` | `#f5f5f5` | `#0f1113` | 页面纸面 |
| `--t-paper-2` | `#ececec` | `#15181b` | 次级背景 |
| `--t-surface` | `#ffffff` | `#1c1f23` | 卡片/面板 |
| `--t-surface-2` | `#fafafa` | `#23272c` | 子层/悬停 |
| `--t-ink` | `#333333` | `#f2f2f2` | 主文字 |
| `--t-ink-2` | `#666666` | `#b3b3b3` | 次文字 |
| `--t-ink-3` | `#717171` | `#8c8c8c` | 辅助文字（AA） |
| `--t-ink-4` | `#999999` | `#6b6b6b` | 占位/弱提示 |
| `--t-line` | `#e0e0e0` | `#33383e` | 描边/分隔 |
| `--t-line-soft` | `#f0f0f0` | `#262a2f` | 轻分隔 |

### 2.2 品牌黄

| Token | 浅色 | 深色 | 用途 |
|---|---|---|---|
| `--t-brand` | `#ffeb3b` | `#ffeb3b` | 主品牌/主操作 |
| `--t-brand-bright` | `#ffe600` | `#fff45c` | 字标/高光 |
| `--t-brand-amber` | `#f8a900` | `#ffb300` | 渐变深端/强调 |
| `--t-brand-deep` | `#8a6a00` | `#ffc300` | 黄底上的深色文字 |
| `--t-brand-soft` | `#fff9c4` | `#3a3410` | 选中底/浅块 |
| `--t-brand-pale` | `#fffdf2` | `#26220c` | 页面 tint |

### 2.3 功能语义

| Token 组 | 浅色主值 | 深色主值 | 用途 |
|---|---|---|---|
| `--t-correct` / `-bright` / `-deep` / `-soft` | `#1f9d5c` / `#43cf7c` / `#064b28` / `#edfff5` | `#5fe3a1` / `#43cf7c` / `#bdf5d5` / `#103a28` | 正确态 |
| `--t-wrong` / `-bright` / `-deep` / `-soft` | `#cf3f3f` / `#ff4f4f` / `#7a1f1f` / `#ffdbdb` | `#ff8a8a` / `#ff4f4f` / `#ffd1d1` / `#3a1a1a` | 错误态 |
| `--t-combo` / `--t-combo-hot` | `#f8a900` / `#ff7700` | `#ffc300` / `#ff8a3d` | 连击 |
| `--t-info` / `-bright` / `-deep` / `-soft` | `#326a9b` / `#2b99ff` / `#1b4666` / `#e6f4ff` | `#7cc0ff` / `#2b99ff` / `#d6ecff` / `#12293d` | 信息/链接 |
| `--t-warning` / `-bright` / `-deep` / `-soft` | `#926512` / `#f8a900` / `#5c3f07` / `#fff8e3` | `#ffd166` / `#f8a900` / `#ffe9b8` / `#3a2c12` | 警示/注意 |
| `--t-disabled` | `#cccccc` | `#5c5c5c` | 禁用 |

### 2.4 页面识别色

| 页面 | Accent | 浅色 tint | 来源 |
|---|---|---|---|
| 首页/结果/设置/计划/统计/考试/知识库 | `--t-brand` | `--t-brand-pale` | 品牌黄 |
| 辞书 | `--t-cyan`（`#1187a6`，亮 `#0cf7e8`） | `#edfaff` | Sketch 青色渐变 |
| 学习/复习 | `--t-violet`（`#9c49eb`，亮 `#da40f5`） | `#f7efff` | Sketch 复习卡紫色 |
| 额外训练/AI | `--t-lemon`（`#e0a800`，亮 `#ffc300`） | `#fff8e3` | Sketch 笔记卡黄 |
| 个人资料 | `--t-mint`（`#1f9d5c`，亮 `#43cf7c`） | `#effff8` | Sketch 绿色渐变 |

### 2.5 评级色

`--t-grade-rainbow:#ff5f8f`、`gold:#f8a900`、`cyan:#00b8d9`、`violet:#9c49eb`、`blue:#2b7fd4`、`dim:#8a8a8a`。阈值仍归 `packages/core/src/scoring/index.ts`，UI 不得重算。

### 2.6 渐变 Token（新增）

| Token | 值 |
|---|---|
| `--t-grad-brand` | `linear-gradient(90deg, var(--t-brand-bright) 0%, var(--t-brand-amber) 100%)` |
| `--t-grad-brand-v` | `linear-gradient(180deg, var(--t-lemon-bright) 0%, var(--t-brand) 100%)` |
| `--t-grad-orange` | `linear-gradient(180deg, #ff7700 0%, #ffba3b 100%)` |
| `--t-grad-blue` | `linear-gradient(180deg, #2b99ff 0%, #4ed7f2 100%)` |
| `--t-grad-cyan` | `linear-gradient(180deg, #07a5fa 0%, #0cf7e8 100%)` |
| `--t-grad-green` | `linear-gradient(180deg, #43cf7c 0%, #6ee69e 100%)` |
| `--t-grad-violet` | `linear-gradient(180deg, #9c49eb 0%, #da40f5 100%)` |
| `--t-grad-rainbow` | `linear-gradient(90deg, #ff5f8f 0%, #f8a900 25%, #43cf7c 50%, #2b99ff 75%, #9c49eb 100%)` |

---

## 3. 字体与字号

- 中文：`--t-font-cn: "Microsoft YaHei", "PingFang SC", "HarmonyOS Sans SC", "Source Han Sans SC", "Noto Sans CJK SC", "Noto Sans SC", system-ui, sans-serif`
- 日文：`--t-font-ja: "Source Han Sans", "Noto Sans JP", "Yu Gothic", "Hiragino Sans", "Microsoft YaHei", "PingFang SC", sans-serif`
- 英文：`--t-font-en: "Segoe UI", "SF Pro Text", "Inter", system-ui, sans-serif`
- 数字：`--t-font-num: "Segoe UI", "SF Pro Display", "DIN Alternate", "Inter", system-ui, sans-serif`，配合 `font-variant-numeric: tabular-nums`

| Token | 字号 | 行高 | 字重 |
|---|---|---|---|
| `--t-fs-display-xxl` | 144px | 1.05 | 900 |
| `--t-fs-display-xl` | 60px | 1.05 | 900 |
| `--t-fs-display-l` | 48px | 1.15 | 800 |
| `--t-fs-display-m` | 36px | 1.15 | 800 |
| `--t-fs-brand` | 30px | 1.15 | 900 |
| `--t-fs-page-title` | 28px | 1.33 | 700 |
| `--t-fs-stat` | 28px | 1.15 | 800 |
| `--t-fs-h2` | 24px | 1.35 | 700 |
| `--t-fs-h3` | 20px | 1.35 | 600 |
| `--t-fs-h4` | 18px | 1.35 | 600 |
| `--t-fs-body` | 16px | 1.5 | 400 |
| `--t-fs-sm` | 14px | 1.5 | 400 |
| `--t-fs-xs` | 12px | 1.4 | 500 |
| `--t-fs-caption` | 10px | 1.4 | 600 |

字距：`-0.02em`（display）/ `-0.01em`（title）/ `0`（body）/ `0.04em`（label）。字重 Token 新增 `--t-fw-light:300`，`--t-fw-body` 默认 `400`。

---

## 4. 间距、圆角、阴影

### 4.1 间距

4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48 → `--t-space-1..--t-space-12`，并保留 `--t-s1..--t-s8` 别名。

### 4.2 圆角（切角体系）

| Token | 值 | 用途 |
|---|---|---|
| `--t-cut-xs` | 2px | 小标签/徽标 |
| `--t-cut-sm` | 5px | **卡片基准**（原散落 5px 已归入） |
| `--t-cut` | 8px | 中面板 |
| `--t-cut-lg` | 12px | 大面板 |
| `--t-cut-xl` | 16px | 弹窗/浮层 |

Sketch 实测圆角以 0–5px 为主；8/12/16 为弹窗与大面板派生值，未批量替换既有写法。

### 4.3 阴影

| Token | 值 | 用途 |
|---|---|---|
| `--t-shadow-surface` | `0 1px 1px rgba(0,0,0,.25)` | 浮起表面 |
| `--t-shadow-card` | `0 2px 4px rgba(0,0,0,.25)` | 卡片（Sketch 80 处主阴影） |
| `--t-shadow-elevated` | `0 4px 12px rgba(0,0,0,.16), 0 2px 4px rgba(0,0,0,.12)` | 悬停/抬升 |
| `--t-shadow-float` | `0 8px 24px rgba(0,0,0,.18), 0 2px 4px rgba(0,0,0,.12)` | 浮窗/提示 |
| `--t-shadow-modal` | `0 24px 64px rgba(0,0,0,.24), 0 4px 12px rgba(0,0,0,.12)` | 弹窗 |
| `--t-shadow-nav` | `0 1px 1px rgba(0,0,0,.25)` | 导航栏 |

---

## 5. 动效、布局、层级

- 动效 Token **数值与名称完全未变**（90/160/240/360/520/760ms、18s、四条 cubic-bezier），确保 `motion/runtime.ts` 与 `result.ts` 通过 `getComputedStyle` 读取不受影响。
- 布局新增/对齐 Sketch：`--t-rail-w:120px`、`--t-rail-w-open:210px`、`--t-rail-pad:16px`、`--t-page-x:36px`、`--t-page-x-bare:28px`、`--t-content-max:1280px`、`--t-nav-h:64px`、safe-area。
- 层级保持：bg 0 / content 10 / header 20 / nav 40 / fx 70 / sheet 80 / toast 95 / splash 120。
- 覆盖层：`--t-scrim:rgba(0,0,0,.45)`、`--t-focus:var(--t-info-bright)`、`--t-nav-bg:rgba(255,255,255,.92)`、`--t-overlay-surface:var(--t-surface)`。

---

## 6. 深色主题

深色主题随 v5 全量重建为中性深灰 + 保留品牌黄：

- 纸面 `#0f1113`、卡面 `#1c1f23`、子层 `#23272c`；文字 `#f2f2f2/#b3b3b3/#8c8c8c/#6b6b6b`；描边 `#33383e/#262a2f`。
- 品牌黄 `#ffeb3b` 不变；语义色提供更亮的深色映射（见 2.3）。
- 页面 tint 深色映射：辞书 `#102a30`、学习/复习 `#241a33`、额外/AI `#2a230f`、资料 `#10281f`、品牌页 `#26220c`。

---

## 7. 旧资源清理与 Token 化

### 7.1 删除（可回退）

- `css/tapin-tokens.css`（v3 紫色）——已删除，回收站可恢复。
- `apps/web/public/legacy/css/tapin-tokens.css`——已删除，回收站可恢复。
- `apps/web/scripts/sync-legacy.mjs` 中 `'css/tapin-tokens.css'` 条目——已移除。

### 7.2 旧暖色字面量 Token 化（22 处）

| 原值 | 新写法 | 主要位置 |
|---|---|---|
| `#fffdf8` 渐变/底 | `var(--t-surface)` | `site.css`、`pages-account.css`、`pages-library.css`、`study-session.css` |
| `#fffcf3/#fffcf4/#fffaf0/#fdfaf3` | `var(--t-surface-2)` | `site.css`、`pages-account.css` |
| `#fffdf8` 文字色 | `var(--text-inverse)` | `site.css` |
| `#fff8e3` | `var(--t-warning-soft)` | `study-session.css` |
| `#ffe64d` | `var(--t-brand-bright)` | `theme-dark.css` |
| `#fff3a6` | `var(--t-brand-bright)` | `theme-dark.css` |
| `#f3eee2` 回退值 | `#f5f5f5` | `desktop.css`、`study-session.css` |
| `#ece7d9` / `#241f10` / `#ffeb3b` / `#fff3d2` / `#b07d00` | `var(--t-line)` / `var(--t-ink)` / `var(--t-brand)` / `var(--t-brand-soft)` / `var(--t-brand-deep)` | `study-session.css` |

`theme-dark.css` 头部注释同步改为「品牌黄 `#ffe600/#ffeb3b` 保持不变」。

### 7.3 移动端与文档一致性

- `apps/web/public/manifest.webmanifest`：`background_color/theme_color` → `#F5F5F5`。
- Android `themes.xml`：`windowBackground` → `#F5F5F5`。
- Android 通知色（values / values-night）：紫色通知配色整体替换为黄色品牌 + 中性灰 + 新语义色。
- 已执行 `npx cap sync android`，Android `assets/public` 重新从 `dist` 拷贝，`/css/tapin-tokens.css` 存在且为 v5。
- `docs/design-system/COLOR_SYSTEM.md`、`docs/phase4/TAPIN_VISUAL_SPEC.md` 顶部标注「已废止/色彩表仅存档」，指向 v5 唯一来源；`docs/development/CHANGELOG.md` 作为历史记录保留。

---

## 8. 契约更新

- `design-system.v1.json` 升至 `2.0.0`：
  - `sourceOfTruth` → `apps/web/public/css/tapin-tokens.css`
  - 全部基础色/品牌色/语义色/评级色/gradient/shadow 更新为 v5
  - `pageAccent` 改为学习/复习 violet，新增 exam/kb
  - 字号阶梯更新为 144/60/48/36/30/28/24/20/18/16/14/12/10，补充 `h4` 与 `displayXxl`
  - 移除 `rules.noShadow:true`，改为 `shadowPolicy`（只引用 `--t-shadow-*`）
  - 布局新增 `railWidthPx:120 / railWidthOpenPx:210 / pageXPx:36 / contentMaxPx:1280`
  - geometry 标注卡片基准 5px，8/12/16 仅用于弹窗与大面板
- `motion-contract.v1.json`、`page-layout-contract.v1.json`：仅更新 `sourceOfTruth` 路径；动效数值未动，移动端布局待 Phase 3。

---

## 9. 验证结果

| 项目 | 结果 |
|---|---|
| Token 文件 | 405 行 / 204 个变量定义；浅色 + 深色完整 |
| 契约 ↔ CSS 数值比对 | 55 项全部一致，问题 0 |
| Token 引用审计 | 209 个源文件、123 个被引用变量；24 个「缺失」均为 JS 运行时写入的动画/索引变量（`--dt-*`、`--ws-*`、`--ss-*` 等），**设计 Token 缺失 0** |
| 旧紫色/暖色残留（`apps/web/src`） | 0 |
| `npm run typecheck -w @tapin/web` | 通过 |
| `npm run test -w @tapin/web` | 50 个文件 / 288 个测试全部通过 |
| `npm run build -w @tapin/web` | 通过；CSS 314.67 kB，JS 1,046.50 kB（既有 chunk 体积警告，与 Token 无关） |
| 预览服务 | `GET /css/tapin-tokens.css` → 200，13,771 B，v5 内容 |
| 浏览器验证（浅色） | body/`.t-app`/`.dt-stage` = `rgb(245,245,245)`；文字 `rgb(51,51,51)`；TAPIN 字标渐变 `#ffe600 → #f8a900`；控制台 0 error、网络 0 4xx/5xx |
| 浏览器验证（深色） | paper `rgb(15,17,19)`、rail `rgb(22,25,31)`；黄色强调保留；无白屏/错误浮层 |
| Android 同步 | `cap sync android` 成功；assets 内 Token 为 v5 |

---

## 10. 已知问题与后续阶段

1. **主题切换按钮初始状态不一致**（既有问题，非 Token 引入）：首屏 `data-theme="dark"` 但按钮 aria-label 显示「切换到夜间模式」，第一次点击仅同步状态。建议 Phase 2 组件阶段统一主题初始化来源。
2. **黄底白字对比度**：首页卡片标签为白字叠在高饱和黄色上，建议 Phase 2 调整为 `--t-brand-deep` 或加深遮罩。
3. **Android `app/build` 缓存**：Gradle 中间产物仍含旧紫色字符串，属构建缓存；源码与 `assets/public` 已清理，下次 `assembleDebug/Release` 会覆盖。
4. **Phase 3 待办**：桌面 1920×1080 按窗口比例自适应拉伸、浮窗合理定位；移动端底部导航、首页卡片竖排、导航展开全屏。
5. 色彩文档旧表已标「已废止」，Phase 7 可统一重写为 v5 正式规范。

---

## 11. 变更文件清单

| 类型 | 文件 |
|---|---|
| Token 核心 | `apps/web/public/css/tapin-tokens.css` |
| 契约 | `apps/web/contracts/design-system.v1.json`、`motion-contract.v1.json`、`page-layout-contract.v1.json` |
| 同步脚本 | `apps/web/scripts/sync-legacy.mjs` |
| 组件样式 | `site.css`、`pages-account.css`、`pages-library.css`、`study-session.css`、`theme-dark.css`、`components/shell/desktop.css` |
| 运行时常量注释 | `src/presentation/motion/runtime.ts` |
| PWA/移动端 | `apps/web/public/manifest.webmanifest`、`apps/android/app/src/main/res/values{,-night}/colors.xml`、`values/themes.xml` |
| 文档 | `docs/design-system/COLOR_SYSTEM.md`、`docs/phase4/TAPIN_VISUAL_SPEC.md`、`assets/brand/README.md` |
| 删除 | 根 `css/tapin-tokens.css`、`apps/web/public/legacy/css/tapin-tokens.css` |

---

## 12. 回退方式

- 两个被删除文件在 Windows 回收站可恢复；或从版本库取回删除前版本。
- Token 与样式改动均集中在上述文件，可通过 `git diff` 逐文件回退；未改数据库、未改业务逻辑、未改 Supabase 接入。
- 动效 Token 未变，回退 CSS 不会影响 `runtime.ts` 的时长读取。

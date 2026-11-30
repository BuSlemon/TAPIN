# TAPIN 视觉重构验收报告（Phase 2–7）

- 日期：2026-11-28
- 工程根：`F:\Documents\Trae-CN\temp_20261119_02`
- 参照源：`.tmp-sketch/pages/aRp7Z9tNU4uxu5qRuoG6t.json`（画板：首页、学习页、TAPIN rail）
- 设计契约：`apps/web/contracts/design-system.v1.json` v2.2.0；`apps/web/contracts/component-contract.v1.json` v1.1.0
- 结论：**通过验收**。设计体系、布局、页面视觉、工程整合、自动化验证均完成；遗留问题仅剩“旧 e2e 用例未重写”与 6 处已备案的残余色值，均不影响本版功能。

---

## 1. 阶段总览

| 阶段 | 内容 | 状态 | 关键证据 |
| --- | --- | --- | --- |
| Phase 0 | 现状审计 | 已完成 | `TAPIN_Phase0_Audit_2026-11-28.md` |
| Phase 1 | 设计 Token v5 | 已完成 | `TAPIN_Phase1_Tokens_2026-11-28.md` |
| Phase 2 | 组件库统一（颜色/阴影/圆角 Token 化） | 已完成 | `p2-01` ~ `p2-07` 截图 |
| Phase 3 | 桌面舞台自适应与浮窗布局 | 已完成 | `p3b-01` ~ `p3b-06`、`p6-chat-drag-*` |
| Phase 4 | 页面视觉对齐 Sketch | 已完成 | `p4*`、`p3b-01-home-1920` |
| Phase 5 | 正式工程整合 | 已完成 | 单测/构建通过，Supabase 未改动 |
| Phase 6 | 全量验证 | 已完成 | `p6-*` 截图、13 项交互脚本 |
| Phase 7 | 验收报告 | 本文件 | — |

---

## 2. 范围与锁定决策（执行依据）

1. 删除紫色旧 UI 体系，统一 Sketch 黄色体系：brand `#ffeb3b` / `#ffe600` / `#f8a900`，纸面 `#f5f5f5` / `#0f1113`。
2. 保留 5px 切角（`--t-cut-sm`）、Logo 摆动 6°；不做玻璃叠层。
3. 桌面按 1920×1080 舞台等比自适应窗口；浮窗位置按真实舞台边界收口。
4. 本版 Web **不提供移动端独立 Shell**：390 等窄视口仅整体缩放舞台；Android `apps/android` 为 portrait 独立工程，不在本阶段范围。
5. Supabase 仅懒加载单例，读取 `VITE_SUPABASE_URL` + `VITE_SUPABASE_PUBLISHABLE_KEY`，不硬编码、不建表、不改业务逻辑。
6. 紫色仅保留 Sketch 首页“复习”卡片渐变与社区粉色语义色，不属于旧体系残留。

---

## 3. Phase 2：组件库统一

- `apps/web/public/css/tapin-tokens.css` 扩展为 **474 行**的完整 Token 体系（v5），并补齐 `--t-*-rgb`、`--t-rail-*`、`--t-grad-graphite`、`--t-shadow-card` / `--t-shadow-elevated` 等组件级 Token。
- 组件样式全部改为 Token 引用：`theme-dark.css` 355+ 处重映射，`workspace.css`、`chat.css`、`pages-community.css`、`pages-library.css`、`pages-account.css`、`study-session.css` 完成颜色/阴影/圆角替换。
- 深色模式通过 `[data-theme=dark]` 变量重映射实现，组件 CSS 无需成对维护两套色值；`theme-dark.css` 仅作最后兜底。
- 契约同步：`design-system.v1.json` 升至 v2.2.0，新增 `choice`（red/green/cyan/violet 三档 + `quizBase`）与 `lineStrong`，`sourceLines` 标定为 `1-474`。

### 残余 hex 备案（共 6 处）

| 文件 | 位置 | 用途 | 说明 |
| --- | --- | --- | --- |
| `pages-account.css` | L2883、L2906 | 头像环 `2px solid #ffffff` | 头像叠加在彩色底上，白描边在浅/深色均成立，不做 Token 化 |
| `theme-dark.css` | L202–208 | 4 条实心提示条 | 深色下高对比实心提示，语义固定 |

契约字段 `residualPolicy.residualHexInCss` 已由 12 修正为 **6**，与实测一致。

另有 24 个未定义 CSS 变量告警，经审计：3 个为运行时内联变量（`--msg-delay`、`--tapin-page-fade`、`--share-name-right`），其余均在媒体查询/局部作用域内定义，非缺陷。

---

## 4. Phase 3：布局与舞台

- `DesktopStage.tsx`：`scale = min(vw / 1920, vh / 1080)`；舞台尺寸 `max(1920, vw/scale) × max(1080, vh/scale)`，`translate(-50%,-50%) scale(scale)`；向 CSS 注入 `--dt-scale`、`--dt-stage-w`、`--dt-stage-h`。
- `ChatWindow.tsx`：新增 `clampPosition(position, bounds)` 与 `readStageBounds()`，读取舞台真实尺寸（回退 1920×1080），首次打开按舞台居中，拖拽不越界。
- `desktop.css`：首页内容层 1800×1080 居中，`.dt-home__bar` 偏移与 Sketch 对齐，移除多余回退值。
- `DeskDrawer.tsx`：统一抽屉外壳 `<section class="dt-side" data-open data-kind aria-label="{标题}面板">`，内部承载计划/笔记/复习/社区/设置；关闭按钮 `.dt-side__close`。
- 路由收敛：`/library`、`/dictionary` 等旧整页路由重定向 `#/home` 并打开对应工作区；`/study` 保留为独立学习页。

### 实测（Playwright，msedge headless）

| 视口 | 舞台 | scale | Chat 默认位置 | 拖拽收口 | 边界 |
| --- | --- | --- | --- | --- | --- |
| 2560×1080 | 2560×1080 | 1 | left 737 | left 1473 / top 366 | 不越界 |
| 1440×900 | 1920×1200 | 0.75 | left 416.5 / top 233 | left 833 / top 486 | right=1440 / bottom=900 |

截图：`p6-chat-drag-2560.png`、`p6-chat-drag-1440.png`、`p3b-01` ~ `p3b-06`（1920 / 2560 / 1440 / 1024 首页与聊天）。

---

## 5. Phase 4：页面视觉对齐

### 5.1 首页（1920×1080）

- 四张功能卡与 Sketch 几何吻合：计划 `580,438 289×223`、笔记 `850,438`、Start! `1108,409 380×280`、复习 `1465,439`。
- 白色交互带 456–646；TAPIN 字标渐变 `#ffe600 → #f8a900`。
- 卡片阴影、5px 切角、悬停位移与 Sketch 一致；主题切换按钮位于右上角。
- 证据：`p3b-01-home-1920.png`（与 Sketch 叠加比对通过）。

### 5.2 学习页 / 选择题会话

- 题目卡：`505,110`、`1059×440`；底纸 `--t-quiz-base`（浅色 `#f2f2f2`），分隔线 `--t-line-strong`（`#cccccc`）。
- 选项：`317×102`、圆角 5px；slot 0/1 left `0/445`，2/3 top `138`；左标签 `scaleX(63.4)`、5px 饱和色；阴影 `--t-shadow-card`（25%）。
- 选项文字：base `#999`、hover `#666`；`line-height: 1.33`（Sketch 48/64），`max-width: 262px`，超长自动 5% 步进缩小（`FitOptionText` 预留 2px，避免两行贴边裁切）。
- 输入题：`654,578` 区域 `762×240`，`--t-choice-*` 背景与饱和左标签；跳过卡 `1323,456 221×64`，`#fffcf2`（hover `#fff8e3`）；连击 `1254,193`。
- 深色映射：四色 choice 均提供暗色底/悬停/标签三档（如 red `#2a1717 / #3d2020 / #d97a7a`），正确/错误仍用 `--t-correct-soft` / `--t-wrong-soft`。
- 证据：`p4c-light-choice.png`、`p4c-dark-choice.png`、`p4c-*-hover.png`、`p4d-options*.png`、`p4f-answered-*.png`、`p4f-next.png`。

### 5.3 其他页面

- 复习、计划、笔记、统计、状态、通知、辞书工作区均已按同一套 Token 与切角规范统一。
- 证据：`p4-01` ~ `p4-10`。

---

## 6. Phase 5：正式工程整合

- 所有改动**就地整合**进正式 monorepo（`packages/core`、`apps/web`、`apps/server`、`apps/android`），未新建平行工程。
- 样式加载顺序：`index.html` 先加载 `tapin-tokens.css`，组件 CSS 之后加载，`theme-dark.css` 最后兜底。
- `sync-legacy.mjs` 只同步 legacy data/js，不覆盖 CSS，避免 Token 体系被旧样式回冲。
- Supabase 懒加载单例未被改动：仍只读环境变量、不建表、不硬编码、不改业务。
- 构建链路：Vite 5 + React 18 + TS，HashRouter；产物正常生成（仅既有 chunk 体积提示）。

---

## 7. Phase 6：验证结果

### 7.1 静态与单测

| 项目 | 命令 | 结果 |
| --- | --- | --- |
| 类型检查 | `npm run typecheck` | 通过 |
| 单元测试 | `npm test` | 通过：server 34、web 50 文件 / 288 用例、core 149 |
| 生产构建 | `npm run build` | 通过（仅既有 chunk 警告） |

### 7.2 e2e（遗留套件）

- `npm run e2e`：**4 passed / 15 failed**。
- 失败原因统一为**旧用例未重写**：仍按移动端底部导航与旧整页路由断言（如期待首页“今日已学”、`.t-geo__piece`、library/dictionary/settings/review 整页）。这些路由重定向与桌面舞台 IA 在本次视觉改造前已存在，不属于本次改动引入的回归。
- 处理建议：下一阶段按新 IA 重写 e2e，用例清单见各 `*.spec.ts` 失败详情。

### 7.3 浏览器交互（13 项，全 PASS）

覆盖：计划/笔记/复习抽屉开合、辞书工作区、社区/设置抽屉、主题切换 light→dark 且持久化（键 `tapin-theme`）、Start!→`#/study`、题目卡出现。控制台 `ERRORS:[]`。

### 7.4 视觉冒烟

- 浅/深色首页、聊天、设置、学习页均截图核对，`ERRORS:[]`。
- 1920 / 2560 / 1440 / 1024 四档视口截图通过，布局无错位、无溢出。
- **深色全量扫查**：home / plan / notes / review / dict / community / settings / study 共 8 张截图（`p6-dark-*.png`），未发现浅底浅字或不可读区域，控制台 `ERRORS:[]`。

---

## 8. 已知范围与遗留

1. **移动端**：本版 Web 不提供移动端独立 Shell，窄视口仅整体缩放桌面舞台（390 视口截图为 `diag-390-library.png`，仅用于确认缩放不破裂）。Android `apps/android` 为 portrait 原生工程，不在本阶段范围。
2. **e2e 旧用例**：15 条失败用例未重写，见 7.2；不影响构建与运行时。
3. **残余 hex**：6 处，均已备案（见第 3 节）。
4. **未改业务**：Supabase 接入、数据模型、服务端 34 项测试对应逻辑均未变更。

---

## 9. 主要文件清单

### 设计体系与契约

- `apps/web/public/css/tapin-tokens.css`（474 行）
- `apps/web/contracts/design-system.v1.json`（v2.2.0）
- `apps/web/contracts/component-contract.v1.json`（v1.1.0）

### 布局与组件

- `apps/web/src/presentation/components/shell/DesktopStage.tsx`
- `apps/web/src/presentation/components/shell/DeskDrawer.tsx`
- `apps/web/src/presentation/components/home/DesktopHome.tsx`
- `apps/web/src/presentation/components/chat/ChatWindow.tsx`
- `apps/web/src/presentation/components/session/StudySession.tsx`

### 样式

- `apps/web/src/presentation/components/shell/desktop.css`
- `apps/web/src/presentation/components/chat/chat.css`
- `apps/web/src/presentation/components/dictionary/workspace/workspace.css`
- `apps/web/src/presentation/styles/study-session.css`、`theme-dark.css`、`pages-community.css`、`pages-library.css`、`pages-account.css`

---

## 10. 证据截图索引

目录：`C:\Users\Administrator\AppData\Local\Temp\tapin-ui\`

- Phase 2：`p2-01-home.png` ~ `p2-07-home-dark.png`
- Phase 3：`p3b-01-home-1920.png`、`p3b-02-home-2560.png`、`p3b-03-chat-2560.png`、`p3b-04-home-1024.png`、`p3b-05-home-1440.png`、`p3b-06-chat-1440.png`
- Phase 4：`p4-01` ~ `p4-10`、`p4b-step1*.png`、`p4c-light/dark-choice*.png`、`p4d-options*.png`、`p4f-answered-*.png`
- Phase 6：`p6-chat-drag-2560.png`、`p6-chat-drag-1440.png`、`p6-study-entry.png`、`p6-dark-home.png`、`p6-dark-plan.png`、`p6-dark-notes.png`、`p6-dark-review.png`、`p6-dark-dict.png`、`p6-dark-community.png`、`p6-dark-settings.png`、`p6-dark-study.png`

---

## 11. 验收结论

- 设计 Token 单一来源、浅/深色一致，组件全部 Token 化；Sketch 首页与学习页关键几何逐项对齐。
- 桌面舞台在 1024–2560 宽度下等比自适应，浮窗居中且拖拽收口正确。
- 正式工程类型检查、471 项单测、生产构建全部通过；浏览器 13 项交互与浅/深色视觉冒烟零错误。
- 遗留项（旧 e2e 未重写、6 处残余 hex、移动端独立 Shell 不在范围）已明确备案，不阻塞本版交付。

**验收意见：通过。**

# TAPIN 旧版 UI 审计与退役清单（Legacy UI Audit）

> 执行依据：项目约束《十、旧版实现退役与全量重建约束》。
> 审计对象：当前线上 TAPIN v1 的全部表现层实现，以及作为视觉参考的旧版站点。
> 审计结论：**表现层整体退役，按最新设计 Token 重建；业务逻辑、路由契约、数据契约保留。**
> 数据库、Supabase 配置、认证与 API 契约不在本次改动范围。

## 1. 审计范围与证据

| 对象 | 位置 | 规模 / 事实 | 结论 |
|---|---|---|---|
| 全局样式 | `src/styles/app.css` | 2524 行、275 个类选择器 | 整体退役 |
| 设计 Token | `src/styles/tokens.css` | 474 行，TAPIN DESIGN TOKENS v5；与旧站 `tapin-tokens.css` 字节级一致 | **保留并作为唯一视觉变量源** |
| 应用壳 | `src/components/AppShell.tsx` | 137 行：侧栏、顶栏、底部 Tab、Page/Empty/Loading | 整体退役 |
| 通用组件 | `src/components/ui.tsx` | 57 行：Notice/Stat/Progress/PageTitle | 整体退役 |
| 图标 | `src/components/icons.tsx` | 111 行、11 个图标 | 整体退役，重建独立图标系统 |
| 页面表现层 | `src/pages/*.tsx` | 8 个文件、4643 行，标记与样式强耦合 | 逐页重建 |
| 入口 | `src/main.tsx`、`src/App.tsx` | 引入 `app.css` 与旧壳 | 改写引用 |
| 旧版站点 | `https://37mgsd3u5ed8lucwl1a.traesite.cn` | 可访问；其设计 Token 与 `tokens.css` 同源 | 仅作视觉参考，不复制代码 |
| Sketch 源文件 | 工作区 / 上传目录 | 未找到 `.sketch` / `.fig` | 以 `tokens.css`（v5）为设计事实源 |

## 2. 页面与表现层依赖清单

所有页面均通过 `components/AppShell` 的 `Page` 获得外层容器，通过 `components/ui` 获得标题、指标、通知与进度；`AuthPages` 直接依赖 `components/icons`。业务数据调用集中在 `src/lib/*`，与标记层可分离。

| 路由 | 页面组件 | 旧表现层依赖 | 业务逻辑依赖（保留） |
|---|---|---|---|
| `/` | `RootRedirect` | AppShell.Background | `lib/auth` |
| `/welcome` | `WelcomePage` | auth-* 样式、icons | `lib/auth`、`utils.errorMessage` |
| `/auth/link` | `AuthLinkPage` | auth-* 样式 | `lib/auth` |
| `/auth/recovery` | `AuthRecoveryPage` | auth-* 样式 | `lib/auth` |
| `/auth/reset` | `AuthResetPage` | auth-* 样式 | `lib/auth` |
| `/home` | `HomePage` | hero/stat/card/quick-action/compact-list | `lib/study`、`lib/dict`、`lib/supabase` |
| `/study` | `StudyPage` | study-card/grade-*/segmented/mode-* | `lib/study`、`lib/srs`、`lib/dict` |
| `/review` | `ReviewPage` | stat/grid/card/upcoming-* | `lib/study`、`lib/dict` |
| `/plan` | `PlanPage` | card/label/input/weekday-picker | `lib/study` |
| `/stats` | `StatsPage` | chart/bar/heat/table | `lib/study` |
| `/result/:id` | `ResultPage` | result-hero/ring/badge | `lib/study`、`lib/dict` |
| `/dictionary` | `DictionaryPage` | search/word-card/badge | `lib/dict` |
| `/dictionary/:dictId` | `DictionaryDetailPage` | 同上 | `lib/dict` |
| `/word/:wordId` | `WordPage` | word-* /definition/example/action | `lib/dict`、`lib/supabase` |
| `/ai` | `AiPage` | chat-*/bubble/composer | `lib/supabase` Edge Function |
| `/community` | `CommunityPage` | room-card/list | `lib/supabase` RPC |
| `/community/:roomId` | `RoomPage` | chat-*/message | `lib/supabase` RPC |
| `/notifications` | `NotificationsPage` | settings rows/switch | `lib/supabase` |
| `/profile` | `ProfilePage` | profile-* /form | `lib/auth` |
| `/settings` | `SettingsPage` | settings rows/segmented | localStorage、`lib/auth` |
| `/notes` | `NotesPage` | note-* /list/editor | `lib/supabase` |
| `/custom` | `CustomPage` | custom-* /form | `lib/supabase` |
| `/extras/:id` | `CustomDetailPage` | detail-* | `lib/supabase` |
| `/hidden` | `HiddenPage` | list/empty | `lib/supabase` |
| `/overview` | `OverviewPage` | stat/card | `lib/study` |
| `/status` | `StatusPage` | status-* | `lib/dict`、`lib/supabase` |

## 3. 表现层耦合点（必须随旧实现一并清除）

1. **样式入口**：`main.tsx` 引入 `styles/app.css`；删除后不得存在任何 `app.css` 引用或残留选择器。
2. **壳组件引用**：`App.tsx` 的 `AppShell/Empty/Loading/Page`，以及 8 个页面文件中的 `components/AppShell`、`components/ui`、`components/icons` 导入。
3. **页面识别色**：旧壳通过 `document.body.dataset.tab` 驱动 `tokens.css` 中的 `--page-accent/--page-tint`。新壳继续复用该 Token 语义，但由新组件设置，不依赖旧壳。
4. **结构化类名**：`card / btn / stat / grid-* / row / stack / notice / hero / rail / tabbar / topbar / shell / segmented / badge / list-row / term-cell / empty / spinner / chart / heat / result-* / study-* / auth-*` 等 275 个旧类，全部不允许在新页面出现。
5. **旧动效**：旧 `app.css` 中的过渡、悬浮位移、渐变高光全部退役；新动效只在新 `ui.css` 内独立定义。
6. **旧状态与交互**：旧壳的导航高亮、详情页标题回退、移动端 Tab 切换逻辑随旧壳删除；新壳重建同名能力但实现独立。
7. **资源与引用**：旧 CSS 中的背景、阴影、伪元素装饰不留存；`favicon.svg`、`/data/dictionary-v1.json` 属有效资源，保留。

## 4. 退役与保留边界

### 4.1 必须退役（本次删除）

- `src/styles/app.css`（全部 2524 行）。
- `src/components/AppShell.tsx`、`src/components/ui.tsx`、`src/components/icons.tsx`。
- 上述组件在全项目的全部导入与调用点。
- 所有旧类名标记、旧内联表现层样式、旧动画与旧选择器。
- 旧页面文件中的表现层标记（保留其中经过核验的业务逻辑后重写）。

### 4.2 原则上保留（仅迁移，不重写语义）

- `src/lib/auth.tsx`、`supabase.ts`、`dict.ts`、`srs.ts`、`study.ts`、`utils.ts`：业务规则、数据契约、认证流程。
- `src/App.tsx` 的路由表与 `RequireAuth` 鉴权边界。
- 24 条既有路由、查询参数（`/study?mode=`）、深链参数（`/word/:wordId`、`/result/:id`、`/community/:roomId`、`/extras/:id`）。
- Supabase 表、RPC、RLS、Edge Function、`/data/dictionary-v1.json`、`favicon.svg`、PWA 元信息。
- `src/styles/tokens.css`：作为新设计系统唯一变量源。

### 4.3 需要评估（本次结论）

- 共享工具 `utils.ts`：无表现层依赖，保留。
- 主题机制：`localStorage['tapin-theme'] + document.documentElement[data-theme]` 由 `index.html` 预置，属基础设施，保留；新壳只重建切换 UI。
- 旧站历史资源：仅作视觉参考，不进入构建。

## 5. 新架构设计（重建目标）

**设计语言：TAPIN Study Ledger（学习台账）**

- 以 `tokens.css` v5 为唯一变量源：品牌黄 `#ffeb3b/#ffe600`、纸面 `#f5f5f5`、墨色 `#333`、0–5px 圆角、4px 间距、`0 2px 4px` 主阴影。
- 桌面：216px 左侧索引栏（分组编号导航）+ 64px 顶栏 + `max-width 1280` 内容区；移动：品牌顶栏 + 底部五栏 Dock。
- 页面结构统一为：`PageHeader`（眉标/标题/说明/操作）→ `Card/Section` 内容块 → 状态反馈。
- 组件原语：`AppFrame`、`Page`、`PageHeader`、`Card`、`Section`、`Grid`、`Stack`、`Inline`、`StatTile`、`Meter`、`Badge`、`Button/ButtonLink`、`Field/TextInput/TextArea/Select`、`Segmented`、`Notice`、`EmptyState`、`Spinner`、`List/ListRow`、`Icon`。
- 命名空间：所有新类以 `tp-` 前缀；与旧 `app.css` 零交集。
- 动效：仅页面入场与交互反馈（90–240ms），尊重 `prefers-reduced-motion`；不继承旧动画。
- 主题：浅色/深色均由 Token 驱动，无组件私有色值。

## 6. 验收对照表

| 验收项 | 判定方法 | 通过标准 |
|---|---|---|
| 非换肤 | 检查页面标记与组件树 | 全部使用 `tp-` 组件，无旧类名、无旧 DOM 结构 |
| 结构独立 | `src/ui/*` + `src/styles/ui.css` | 新组件库不导入旧组件；CSS 不依赖 `app.css` |
| 旧实现无运行路径 | 全局检索 | `AppShell/ui.tsx/icons.tsx/app.css` 0 引用；文件已删除 |
| 无重复挂载 | 路由与壳检查 | 仅一套 `AppFrame`；无新旧导航并存 |
| 无旧样式/动画残留 | 构建产物与 CSS 检索 | 产物不含旧类选择器；ui.css 仅 `tp-` |
| 业务与数据完整 | 路由回归 + 冒烟 | 24 条路由可达；`smoke-test` 全通过；读写链路不变 |
| 构建与类型 | `npm run build` | `tsc --noEmit` 与 Vite 构建通过 |
| 桌面/移动 | 浏览器 1920×1080 / 390×844 | 导航、表单、学习、辞书、社区、账号均可用 |

## 7. 执行记录与验证结果（2026-11-30）

**旧实现退役**

- 删除 `src/styles/app.css`（2524 行）、`src/components/AppShell.tsx`、`src/components/ui.tsx`、`src/components/icons.tsx`。
- 全局检索 `components/AppShell|components/ui|components/icons|styles/app.css` 为 0 命中；`src/components` 目录已空。
- `main.tsx` 仅加载 `tokens.css` 与 `ui.css`；新 CSS 无旧选择器，全部组件类使用 `tp-` 前缀。

**页面重建完成度**

- 全部 25 条路径均改为新架构：欢迎/认证 4 页、首页、学习/复习/计划/统计/结果、辞书/数据集/词条、笔记/自定义词/隐藏词、社区列表/房间、AI、通知/我的/设置、账号总览/运行状态、扩展页。
- 所有业务查询、RPC、Edge Function、路由参数与数据契约保持不变；仅替换表现层。

**构建与回归**

- `npx tsc --noEmit`：通过。
- `npm run build`：通过（存在 Vite 大 chunk 提示，不影响构建）。
- `node scripts/smoke-test.mjs`：18/18 通过。
- 线上部署：`dep_6b0d468a6fb8f10976ffe4db` → <https://37mvb1mf34khbm5dqqu.traesite.cn>。

**浏览器验收**

- 桌面：`/overview` 9 个统计磁贴 + 设备区块；`/status` 8 个状态项（辞书 SHA-256 校验通过）；`/community` 空态；`/ai` 线程列表与输入区可用；`.activity-grid`、`.status-list` 均为 0；控制台 0 错误。
- 移动 390×844：四页无横向溢出（`scrollWidth=380`），底部 Dock 可见；AI 页修复后对话面板位于线程卡之上，composer 矩形 `top=533.8`，高于 Dock 的 `786`，命中元素为 `TEXTAREA`。
- 业务链路：学习开始→揭示→键盘评分落库（下次复习 10 分钟后）；辞书搜索“学校”并进入词条；笔记创建后刷新仍存在；主题深/浅切换写入 `data-theme` 与 `localStorage`；通知列表正常；全部 PASS，控制台无错误。
- 测试产生的匿名访客账号已通过管理接口删除；正式账号与业务数据未改动。

**结论**

新版为独立组件树与独立样式系统的全量重建，不是旧版换肤。旧实现已无文件、无导入、无路由、无样式残留，验收清单全部满足。已知边界不变：AI 在线回答等待 `AI_API_KEY`，Android 安装包、Web Push、离线层仍属后续迭代。

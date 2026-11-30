# TAPIN Phase 0 项目审计报告

- 审计日期：2026-11-28
- 审计范围：`F:\Documents\Trae-CN\temp_20261119_02`（仓库）、`.tmp-sketch`（Sketch 解包）、`docs/`、`apps/web`、`apps/server`、`apps/android`、`packages/`、根目录 `css/` 与 `data/`
- 审计性质：只读。本轮未修改、删除、重命名任何项目文件，未改动数据库与构建产物。
- 基线状态：core 16 文件/149 测试通过；web 50 文件/288 测试通过；web `tsc --noEmit` 与 `vite build` 通过。

---

## 0. 结论摘要（先看）

1. **不存在真实的 `.sketch` 源文件。** 仓库仅有 `.tmp-sketch/` 解包与 `.tmp-sketch.zip`（两者一致）。设计稿只有 1 页、2 个 1920×1080 画板（「首页」隐藏、「学习页」可见），0 个 Symbol、0 个共享样式。它是一份早期灰阶视觉参考，不足以作为「全站设计系统」的唯一依据，也与当前紫色 UI、`docs/design-system` 的移动端规范属于不同设计语言。
2. **当前 Web 是固定 1920×1080 桌面舞台，不是响应式站点。** 全站只有 `DesktopStage` 一套外壳（缩放 + 左 Rail 120/210），没有移动端 Web 布局；`NAV_ITEMS`（底部五栏）只被测试引用。Android 内置的 Web 构建（11/25）与当前 `apps/web` 构建（11/27）不是同一版本，430px 手机截图无法由当前 Web 源码复现。
3. **不存在 Supabase。** 全仓（含 lockfile）无 supabase 依赖、client、migration、RLS、Storage、Edge Function、RPC。实际架构是 **Dexie 本地优先 + Fastify/SQLite 服务端**（`apps/server`，`/api/*`、SSE、WS）。V2.1 任务书同样没有 Supabase；新建 Supabase 会违背现状与既定范围。
4. **Chat / Translation / AI Configuration 没有独立页面。** 翻译是辞书工作区内的 `TranslatePane`；聊天是可用浮窗 `ChatWindow`（消息仅本地，AI 对话经服务端 SSE）；AI 配置位于设置页与聊天面板。若按 V2.0 文案新建独立页面/入口，会破坏现有流程，应改为「现有载体的组件化与视觉统一」。
5. **组件体系是业务组件堆叠，不是完整组件库。** 25 个组件源文件、约 1.0 万行；基础件仅 `primitives.tsx` 中 12 个。缺 Input/Textarea/Select/Checkbox/Radio/Modal/Drawer/Toast/Tabs 等通用件；存在 35 处自建弹层、19 处 Toast、抽屉双实现、33 个原生 input、4 个原生 select。
6. **Token 名义唯一、实际大量绕过。** 128 个 `--t-*`，但 5px 圆角硬编码 316 处、深色主题 555 个选择器/404 个硬编码 hex；`--t-shadow-float` 从未定义，导致 `site.css` 中整条 `box-shadow` 失效。
7. **动效要求与实现不一致。** Logo 摆动为 ±6°（要求 10°–15°）；浮窗有惯性但边缘硬夹取、无回弹；全仓 CSS 无 `mix-blend-mode`，不存在可「保留」的 Darken 混合实现，只有 blur/半透明层。
8. **变更基线不安全。** `master` 最后一次提交为 11/23，当前有 **347 个未提交改动**。进入 Phase 1 前必须先冻结可回退基线。

---

## 1. 审计方法

| 项目 | 内容 |
|---|---|
| 代码审计 | 路由、页面、组件、CSS、Token、数据层、契约、服务端、Android 壳 |
| 资产审计 | 解包 Sketch JSON，统计画板/图层/文字/颜色/特效/组件；核对设计文档 |
| 视觉核对 | 读取现有浅色/深色/学习/通知中心截图，与源码实现交叉验证 |
| 运行核对 | 复用现有单测、类型检查、生产构建结果；本轮未新增写入 |
| 旧报告处理 | 读取 `docs/phase0` 等文档作为线索，但结论以当前代码为准，不直接继承 |

---

## 2. 设计资产清单

### 2.1 Sketch

| 项 | 实测结果 |
|---|---|
| 源文件 | **0 个 `*.sketch`** |
| 可用包 | `.tmp-sketch.zip`（2,576,876 B）；内部 9 条目；与 `.tmp-sketch/` 的 SHA1 一致 |
| 页面 | 1 页「页面 1」 |
| 画板 | **2 个**：首页（1920×1080，`isVisible=false`）、学习页（1920×1080，可见） |
| 隐藏区域 | 非画板组 `TAPIN`（120×1080，817 层），内含隐藏的「辞书」900×1080、「AI/CHAT」1087×714、「导航栏（展开）」210×1080 |
| 文本 | 149 个文本层 / 166 个 run；无共享文本样式 |
| 字体 | 微软雅黑 52、雅黑 Light 43、SourceHanSans-Regular 39、Segoe UI 10、雅黑 Bold 3、Google Sans 1、SegoeUI-Light 1；字重仅 300/400/700 |
| 字号 | 9–144px（正文 12/16，标题 24/28） |
| 颜色 | 519 个 fill（41 个渐变）；高频 `#cccccc`、`#000000`、`#7a7a7a`、`#666666`、`#ffffff`、`#ffeb3b`；0 个共享色板 |
| 组件 | Symbol 0、共享图层样式 0、共享文本样式 0；3 个外部 foreignSymbol，无实例 |
| 特效 | Multiply 混合 7 处；外阴影 83 个；blur 对象 961 个但全部禁用；背景模糊 0 |
| 设计语言 | 灰阶 + 黄色点缀、直角/切角、桌面 1920 视觉稿 |

### 2.2 其他资产

| 资产 | 位置 | 说明 |
|---|---|---|
| 设计规范文档 | `docs/design-system/` | DESIGN_TOKENS、COLOR_SYSTEM、TYPOGRAPHY、GEOMETRY_SYSTEM 等；描述的是移动端紫色体系 |
| 历史阶段文档 | `docs/phase0`、`docs/phase4`、`docs/product` | 已有页面地图/功能清单，但部分内容与当前代码不一致 |
| 调试截图 | 根目录 40+ 个 `.tmp_*.png` | 11/23–11/27，含浅色首页、深色通知中心、学习反馈、答题、阴影实验 |
| 品牌资产 | `assets/brand/`、`public/icons/` | 应用图标、favicon、启动图；启动 SVG 为黄色 `#FFE600`，UI 主色为紫色 `#5b34e8` |
| 任务书 | `TAPIN_跨平台重建总任务书_V2.1.txt/.docx` | V2.1：Web + Android 双端，iOS 暂缓，本地优先；无 Supabase |
| Android Web 包 | `apps/android/app/src/main/assets/public/` | 11/25 构建，入口引用 `/assets/index-BROqti14.js` 与 `/legacy/css/tapin-tokens.css`，与当前 Web 构建不同源 |

---

## 3. 页面地图与完成度

路由定义：`apps/web/src/app/App.tsx:47-71`；导航：`presentation/navigation/routes.ts:216-233`。

### 3.1 路由与承载方式

| 层级 | 路由 | 实际承载 | 状态 |
|---|---|---|---|
| 一级 | `/home` | `OverviewPage` + `DesktopHome` | 完整 |
| 二级 | `/study` | `StudyPage` | 完整，e2e 覆盖 |
| 二级 | `/result/:id` | `ResultPage` | 完整，无页面级测试 |
| 二级 | `/extra/:id` | `ExtraPage` | 完整，e2e 未覆盖 |
| 二级 | `/review` | `ReviewPage` | 完整，e2e 覆盖 |
| 二级 | `/dictionary` | 辞书工作区浮层（路由重定向 `/home`） | 完整 |
| 二级 | `/dictionary/web`、`/dictionary/:dictId` | 网络辞书 / 词书详情 | 完整 |
| 二级 | `/word/:wordId` | `WordDetailPage` | 完整 |
| 二级 | `/hidden`、`/custom` | 隐藏词 / 自定义词 | 完整 |
| 二级 | `/notifications` | `NotificationCenterPage` | 完整 |
| 二级 | `/stats`、`/plan`、`/notes` | 统计 / 计划 / 笔记 | 完整 |
| 二级 | `/settings` | `SettingsPage`（也作为抽屉） | 完整 |
| 二级 | `/status` | 开发/服务状态板 | 非用户功能 |
| 二级 | `/profile` | `ProfilePage` | **孤立页面**，仅测试引用 |
| 入口重定向 | `/ai`、`/community`、`/settings`、`/profile` | `Navigate /home` 后打开浮窗/抽屉 | 架构设计，不是缺页 |

### 3.2 业务模块完成度（按任务书口径）

| 模块 | 当前实现 | 完成度 | 证据/缺口 |
|---|---|---|---|
| Home | `DesktopHome` + `OverviewPage` | 完整（桌面） | 统计、今日学习、计划/复习入口、通知微学习 |
| Learning | `StudyPage` + `StudySession` 体系 | 完整 | 题型、选项、反馈、进度、Combo、结算；core 引擎 149 测试 |
| Review | `ReviewPage` + 本地 review 服务 | 完整 | 会话、结算、题库与知识库整合 |
| Dictionary | `DictionaryWorkspace` + 本地/网络辞书 | 完整 | 搜索、语言、词性、假名、罗马音、释义、来源 |
| Translation | 辞书工作区内 `TranslatePane` | **部分** | 依赖 MyMemory 外部机翻，无离线翻译与独立页 |
| Chat | `ChatWindow` 浮窗（会话/邀请/成员/设置） | **部分** | 消息仅本地；无多人服务端持久化；AI 对话走服务端 SSE |
| AI Configuration | 设置页「AI 解析」+ 聊天面板 | **部分** | 官方模式同源 `/api`，Key 在服务端；自定义模式 Key 存 localStorage |
| Community | `CommunityPage`（桌面抽屉） | 完整 | 无页面级测试、e2e 未覆盖 |
| Plan / Notes / Stats | 独立页面 | 完整 | e2e 未覆盖 plan/notes/stats |
| Notifications | `NotificationCenterPage` + 原生通知桥 | 完整（Web 侧） | Android 通知中心未在真机复核 |
| Settings | `SettingsPage` | 完整 | 含主题、AI、数据、账号（本地） |
| 词书管理 | 隐藏词/自定义词/词书详情 | 完整 | e2e 覆盖 custom，未覆盖 hidden |
| Profile | `ProfilePage` | **孤立** | 未接入路由与导航 |
| Status | `StatusPage` | 开发工具 | 不应计入用户功能完成度 |
| 旧版引擎 | 根目录 `js/` 14 个脚本、`data/` 20 个文件 | 冻结资产 | 不作为新 UI 的实现层 |

### 3.3 与 V2.0 文案的差异

- 不存在独立 Translation / Chat / AI Configuration 页面，对应能力以 **pane / 浮窗 / 设置区** 形式存在。审计建议：按现有载体统一视觉与组件，不新增页面与入口。
- V2.0 要求「检查 Supabase 接入」，实际项目无 Supabase。V2.1 与 `PROJECT.md` 明确本地优先、账号与同步未实现，不能据此新增后端。
- V2.0 的「移动端」在 Web 端没有实现，只有 Android 原生壳内置的旧 Web 构建。

---

## 4. 组件分类清单与重复定义

### 4.1 现有组件（25 个源文件，约 1.0 万行）

| 分类 | 文件数 | 代表文件 | 说明 |
|---|---|---|---|
| UI 基础 | 1 | `ui/primitives.tsx`（381 行） | 12 个组件 + `cx` 工具 |
| 外壳 | 4 | `shell/DesktopStage.tsx`(671)、`AppShell`、`DeskDrawer` | 舞台、rail、抽屉 |
| 覆盖层 | 1 | `overlays/OverlayHost.tsx`(206) | Sheet/Toast 宿主 |
| 聊天 | 6 | `ChatWindow`(817)、`ChatPanels`(783)、`ChatThread`(591) | 浮窗、面板、消息 |
| 辞书 | 3 | `DictionaryWorkspace`(725)、Provider(305)、`JlptMaterialPanel` | 工作区、词条、资料 |
| 学习会话 | 5 | `StudySession`(909)、`SessionRunner`、`ResultPanel` | 答题、结算、部件 |
| 句子 | 2 | `SentenceAnalysis`、`HighlightedText` | 解析与高亮 |
| 首页 | 1 | `home/DesktopHome.tsx`(495) | 首页主体 |
| 通知 | 2 | `NotificationRuntime`、`NotificationCapabilityFacts` | 通知桥与状态 |
| 语音 | 1 | `SpeechControls` | TTS/录音控制 |
| 启动 | 1 | `SplashIntro`(474) | 首帧与开屏 |
| 页面态 | 1 | `PageState` | 空态/错误态 |

`primitives.tsx` 实际导出：`Button`、`Card`、`SectionTitle`、`MetaRow`、`Meter`、`EmptyState`、`BackButton`、`SwitchRow`、`PageHead`、`ScrollViewport`、`ListRow`、`ChipGroup`。

### 4.2 缺失的基础组件

Input、Search Input、Textarea、Password Input、Select、Checkbox、Radio、Switch（仅 SwitchRow）、Slider、Modal、Drawer、Popover、Toast、Tabs、Breadcrumb、Avatar、Badge、Skeleton、Progress（仅 Meter）、Divider。

### 4.3 重复实现与绕过

| 问题 | 规模 | 影响 |
|---|---|---|
| 自建弹层 | Sheet 之外 35 处 `chat-members__invite-layer` / `ss-confirm` / `ss-word-pop` | 层级、焦点、关闭行为不一致 |
| Toast | 19 处 `t-toast` / `chat-notice` | 位置、时长、可访问性不一致 |
| 抽屉 | `DeskDrawer` 与 `dt-ws` 两套 | 交互与动画重复维护 |
| 原生表单 | 33 个 `<input>`、4 个 `<select>` | 无统一尺寸/状态/错误提示 |
| 按钮绕过 | 12 处直写 `t-btn`（Button 使用 196 处） | 样式漂移 |
| 业务卡片类 | 71 个 `*card` 类 | 卡片体系未抽象 |
| 导航定义 | `RAIL_ITEMS`（生产）与 `NAV_ITEMS`（仅测试） | 移动导航实际不存在 |

---

## 5. 设计系统现状与三套设计语言

### 5.1 Token 实际内容（`css/tapin-tokens.css`）

| 类别 | 实际值/规模 |
|---|---|
| 颜色 | `--t-brand #5b34e8`、`--t-paper #f5f2fc`、`--t-ink #1f1740`、功能色（correct/wrong/combo/info/warning）、页面识别色（cyan/pink/lemon/mint）、评级色 |
| 字体 | Inter + PingFang SC / Noto Sans JP / SF Pro / DIN 回退栈；中/日/英/数字四套 |
| 字号 | 56/40/32/24/22/19/15/14.5/12.5/11/10px |
| 行高/字距 | 1.08–1.62；-0.02em / -0.01em / 0 / 0.04em |
| 字重 | 400/500/600/700/800/900 |
| 间距 | 4–48px（4px 基准），另有旧别名 `--t-s1…s8` |
| 几何 | 切角 6/10/16/24/34px（`--t-cut-*`），**无圆角 Token** |
| 动效 | 90/160/240/360/520/760ms + 18s 环境漂浮；4 条缓动曲线 |
| 层级 | z 0–120 |
| 布局 | nav 68、page-x 18/16、content-max 430、safe-area 变量 |
| 兼容别名 | `--radius: var(--t-cut-sm)`、`--shadow: none`、`--v3-*`、`--violet/--pink/--lav` 等 |

### 5.2 三套语言对照

| 维度 | Sketch 实测 | 设计文档 | 当前代码 |
|---|---|---|---|
| 画布 | 1920×1080 桌面 | 360/390/430 移动 | 1920 舞台 + 内容 430 |
| 主色 | 灰阶 + `#ffeb3b` | 紫色 `#5b34e8` | 紫色 `#5b34e8` + 黄色品牌图 |
| 字体 | 微软雅黑/思源/Segoe | Inter/PingFang/Noto | Inter 回退栈 |
| 字号 | 9–144，正文 12 | 10–56，正文 14.5 | 10–56，正文 14.5 |
| 几何 | 直角/切角，0 圆角 | 切角、禁圆角 | **5px 圆角 316 处** |
| 组件 | 0 Symbol/0 共享样式 | 声称完整组件库 | 12 个基础件 + 业务块 |

结论：**代码与设计文档同源（紫色），Sketch 是另一套早期灰阶参考**。全站重建若以 Sketch 为唯一依据，会推翻现有已经确认的紫色设计；若以代码为准，则 Sketch 只能作为首页/学习页的桌面构图参考。此问题必须在 Phase 1 前确认。

### 5.3 Token 落地缺陷

| 缺陷 | 证据 | 后果 |
|---|---|---|
| 5px 圆角无 Token | 316/352 处直接写 `border-radius: 5px`（如 `site.css:263`） | 无法全局调整，与文档「切角」冲突 |
| 阴影 Token 缺失 | `site.css:266` 引用 `--t-shadow-float`，Token 文件无任何 `--t-shadow*` | 该 `box-shadow` 整条失效（含内高光），卡片浮起感丢失 |
| 深色主题非 Token 化 | `theme-dark.css` 555 个 `[data-theme="dark"]` 选择器；404 个硬编码 hex | 主题漂移、维护成本高 |
| 多处硬编码 hex | chat 198、study-session 127、workspace 107、pages-account 69、desktop 46 | 无法保证语义一致 |
| 字体栈分裂 | `desktop.css` 另用 5 套字体（微软雅黑/GenShinGothic/Google Sans 等） | 中英日混排基线不一致 |
| 旧别名与 v3 变量并存 | `--v3-*`、`--radius`、`--shadow: none` | 「唯一来源」不成立，易误用 |

---

## 6. 布局体系现状

| 项 | 现状 |
|---|---|
| 桌面 | `DesktopStage` 固定 1920×1080，按 `min(vw/1920, vh/1080)` 缩放并居中；左 Rail 收起 120 / 展开 210 |
| 页面容器 | `width: min(var(--t-content-max), calc(100% - 64px))`；内容最大 430，S2 断点 1480 |
| 移动 Web | **不存在**：无 mobile shell、无底部导航组件、无 safe-area 引用；`NAV_ITEMS` 仅测试使用 |
| 响应式 | 实际宽度断点仅 2 个（社区 720、词库 1100），其余 `@media` 多为 reduced-motion |
| 触控 | 44px 热区只在聊天/账号少量位置 |
| 浮层 | 辞书工作区、聊天窗、抽屉均为固定像素定位，随舞台缩放 |
| Android | Capacitor WebView；内置 11/25 旧构建，含 430px 移动布局（截图可证），与当前 Web 不同源 |

**结论：**「桌面端框架」存在且完整；「移动端框架」在 Web 端缺失，Android 端是独立旧构建。V2.0 要求「桌面与移动共享 Token、布局可分」，当前只在 Token 层面部分成立，布局层面不成立。

---

## 7. 特殊视觉与动效实测

| 要求 | 实测 | 判定 |
|---|---|---|
| 悬浮窗拖拽有加速度、松手平滑 | `ChatWindow.tsx:375-460`：速度 ×0.45、衰减 0.9；指针捕获 | 基本满足 |
| 不出现位置跳变 | 边缘硬夹取（35–36 行），无边界弹簧/回弹 | **有跳变/顿停风险** |
| 作者 Logo 10°–15° 持续摆动 | `DesktopHome.tsx:188` `ROCK_AMP = 6`，注释「原 ±12° 减半」 | **与 10°–15° 不符** |
| 页面过渡空间连续 | `site.css:141-183` + `AppShell.tsx:52-101` direction/phase | 已实现 |
| 玻璃/透明叠层、Darken 混合 | 有 `blur(6px)`（chat）、`blur(12px) saturate`（深色）；**全仓无 `mix-blend-mode`/Darken** | **无法保留，需参考稿** |
| 焦点区块仅用于强调 | 6° 摆动覆盖率低；未发现多点滥用 | 可控 |
| 交互状态统一 | 按钮/输入存在 hover/active/disabled，但原生 input 与自建弹层各自实现 | 部分满足 |
| 深色主题 | 首帧脚本 + `ThemeProvider` + 555 条覆盖；首页右上角开关 | 可用，但非 Token 化 |

---

## 8. 技术架构与接口清单

### 8.1 技术栈与分层

- React 18 + Vite 5 + TypeScript + HashRouter；monorepo：`apps/web`、`apps/server`、`apps/android`、`packages/core`、`packages/contracts`。
- 分层：`presentation → application/contracts → infrastructure/local`；组合根 `app/bootstrap.ts:54`。
- 状态：React Context/Provider + 服务层；无 Redux；请求状态与动画状态分离度需逐页复核。
- 样式：7 个 CSS 文件 + 根目录 Token；无 CSS-in-JS。

### 8.2 本地数据（Dexie，v5，24 表）

| 分组 | 表 |
|---|---|
| 学习 | progress、sessions、settlements、events |
| 词库/知识库 | customWords、kbWords、kbMaterials、kbItems、kbQuestions、kbTasks、kbSynState |
| 辞书 | dictRemoteCache、dictCandidates、dictProviderState |
| AI | aiConversations、aiMessages、aiCards |
| 笔记/队列 | notes、noteLinks、studyQueue |
| 系统 | state、meta、sync_outbox、sync_cursor |

契约：`application/contracts` 20 个；`packages/contracts` v1（8 实体，2026-11-22 冻结），与 Dexie v5 一致。已知差异：notification_task/reply 契约表为 null，由 state 承接。

### 8.3 服务端接口（`apps/server`，Fastify 5 + SQLite）

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/health` | 健康检查 |
| POST | `/api/auth/guest` | 访客身份 |
| GET | `/api/auth/me` | 当前身份 |
| GET | `/api/knowledge/stats`、`/search`、`/entry/:id`、`/grammar` | 知识库查询 |
| GET | `/api/ai/status` | AI 状态 |
| POST | `/api/ai/chat` | AI 对话（SSE） |
| POST | `/api/agent/token`、GET `/api/agent/status` | Agent 令牌/状态 |
| GET | `/api/web/page` | 网页抓取 |
| WS | `/ws/agent` | Agent 通道 |

Vite 代理 `/api`、`/ws` → `127.0.0.1:8787`；根 `dev` 只启动 Web，服务端需单独启动。

### 8.4 账号、同步与 AI

- 账号：仅本地身份 `tapin.account.v1`；`signIn` 返回 `LOCAL_ONLY`。
- 同步：`sync` 恒返 `SYNC_NOT_CONFIGURED`；事件写入 `sync_outbox` 但**无发送端**。
- AI 官方模式：同源 `/api`，Key 只在服务端（`AI_BASE_URL/AI_API_KEY/AI_MODEL`），超时 15s、重试 1、缓存 10 分钟/60 条。
- AI 自定义模式：浏览器直连，Key 存 localStorage。
- 辞书网络源：bangumi、Wikipedia、DuckDuckGo、r.jina.ai；机翻 MyMemory。

### 8.5 测试覆盖

| 层级 | 结果/覆盖 |
|---|---|
| core 单测 | 16 文件 / 149 测试通过 |
| web 单测 | 50 文件 / 288 测试通过 |
| 页面级测试 | 13/18；缺 Community、Result、Study、Status、WebPageDetail 页面测试 |
| e2e | 11 文件 / 19 用例；覆盖 home、study→result、review、library→word、custom、notifications、settings、motion/transition/perf |
| e2e 缺口 | extra、hidden、stats、plan、notes、status、community、AI chat、Android 通知中心 |

---

## 9. 风险清单

| ID | 风险 | 等级 | 影响 | 建议 |
|---|---|---|---|---|
| R1 | Sketch 非源文件且与现设计语言冲突 | 高 | 按 Sketch 重建会推翻已确认的紫色体系 | 先确认权威设计源 |
| R2 | 设计文档（移动/切角）与实现（桌面/5px 圆角）冲突 | 高 | Token/组件规范无法同时满足 | 以 5px 圆角为准更新文档，或确认改回切角 |
| R3 | Web 无移动布局，Android 使用旧构建 | 高 | 「全站双端」无法验收 | 先定平台策略，再建第二布局 |
| R4 | 组件重复（弹层/Toast/抽屉/原生表单） | 高 | 重构期行为漂移、层级冲突 | 建注册表，按使用点替换 |
| R5 | 阴影 Token 未定义导致 box-shadow 失效 | 中高 | 卡片层级视觉缺失 | Phase 1 首项修复 |
| R6 | Logo 摆动 6° vs 要求 10–15° | 中 | 验收不符 | 需确认取值 |
| R7 | 无 Darken 混合实现 | 中高 | 要求「保留」但无可保留对象 | 需参考截图/旧资产 |
| R8 | 347 个未提交改动、基线 11/23 | 高 | 无法回退、无法审计差异 | 冻结基线后再动工 |
| R9 | 同步/账号未实现 | 中 | 不能承诺跨设备能力 | 明确排除范围 |
| R10 | 深色主题 555 选择器/404 hex | 中 | 主题漂移、回归成本高 | 逐步 Token 化 |
| R11 | 页面/e2e 覆盖缺口 | 中 | 重构无安全网 | 先补关键路径测试 |
| R12 | 品牌色双重性（黄色 Logo/紫色 UI） | 低中 | 品牌识别不统一 | 定义主/辅色规则 |

---

## 10. 变更控制与基线

- 当前分支 `master`；最后提交 `1b6b812`（2026-11-23）。
- `git status --short`：**347 项**（含 `apps/android`、`apps/web`、`.gitignore` 等）。
- 建议在 Phase 1 前执行（需用户批准）：
  1. 在独立分支提交当前工作树，打标签 `pre-design-system-v2`；
  2. 另存一份不含 `node_modules/dist/build` 的源码快照；
  3. 记录 `apps/web/dist` 与 Android assets 的构建哈希；
  4. 不修改 Dexie schema、不重建数据库、不新建 Supabase。
- 每项改动必须记录：对象、原因、原表现、新表现、影响页面/业务、回退方式。

---

## 11. Phase 1 执行计划（Design System）

> 本轮只审计。以下计划待确认后执行，不包含页面重绘。

### 步骤 0：冻结基线
分支 + 标签 + 快照；确认构建可复现；记录当前浅色/深色关键页截图作为视觉回归基线。

### 步骤 1：确立唯一 Token 源
- 以 `css/tapin-tokens.css` 为唯一入口，新增：
  - 圆角 Token：`--t-radius-*`（以 5px 为基准，含 5/8/10/12/16/24/pill 的实际使用映射）；
  - 阴影 Token：`surface / elevated / floating / modal / nav`，修复 `--t-shadow-float`；
  - 状态色 Token：hover/active/focus/selected/disabled/loading/success/error；
  - 字体 Token：中/日/英/数字四栈 + 字重/行高/字距角色；
  - 动效 Token：保留现有 6 档时长与 4 条缓动，补充 `--t-ease-spring`、`--t-dur-float`。
- 保留切角 Token，但标注为「历史几何」；若确认继续 5px 圆角，则文档同步更新，不保留两套互相矛盾的规范。

### 步骤 2：硬编码盘点与映射
脚本产出「文件 → 属性 → 原值 → Token」映射表；优先处理 `theme-dark.css`、`chat.css`、`study-session.css`、`workspace.css`、`desktop.css`。禁止批量盲替换，逐文件验证。

### 步骤 3：主题归一
把 555 条深色选择器收敛为 Token 覆盖；目标：深色文件只改 Token，不改组件结构；对比度按 WCAG AA 抽检正文/按钮/禁用态。

### 步骤 4：组件注册表与基础件补齐
先登记全部现有组件（名称/类别/参数/状态/复用范围/限制），再按真实使用点补齐 Input、Select、Textarea、Modal/Sheet、Toast、Tabs、Drawer；同批合并 35 处弹层、19 处 Toast、双抽屉。任何替换保持 DOM 语义、键盘行为与现有流程不变。

### 步骤 5：布局体系
- 桌面：保留 1920 舞台与 Rail 空间关系；
- Web 响应式：定义 1440/1024/768/430 四档，内容容器、卡片列数、浮层尺寸、触控热区分档；
- 移动：若确认做 Web 移动端，新建移动 Shell（底部导航来自 `NAV_ITEMS`），不得把桌面端整体缩小；Android 继续使用原生能力，不作为 Web 移动端替代。

### 步骤 6：动效规范
- 浮窗：边界用弹簧/阻尼替代硬夹取，保证无跳变；
- Logo：按确认值实现（6° 或 10°–15°），保持低频、不影响阅读；
- 页面过渡：沿用 direction/phase，统一时长与缓动；
- Darken：拿到参考后实现，必须保留底层内容可见，禁止普通黑遮罩与整体 opacity。

### 步骤 7：文档与验收
- 更新 `docs/design-system/*` 为与代码一致的唯一规范；
- 产出 Token 对照表、组件注册表、布局断点表、动效表；
- Phase 1 出口条件：`tsc`、core/web 测试、e2e 关键路径、build 全通过；1920/1440/1024/430 浅色+深色截图无回退；新增/修改 UI 无硬编码颜色/圆角/阴影；无未定义 CSS 变量。

---

## 12. 需用户确认的阻塞项

1. **权威设计源**：提供完整 `.sketch`，还是以当前紫色实现 + `docs/design-system` 为准？（现有 Sketch 仅 2 画板且首页隐藏）
2. **移动端范围**：Web 需要响应式移动端，还是移动端只由 Android 承担？（V2.1 明确 Android 不是 Web 套壳）
3. **几何**：确认继续全站 5px 圆角，还是恢复文档中的切角体系？
4. **Logo 摆动**：保持现有 ±6°，还是按要求恢复 10°–15°？
5. **Darken 混合**：提供已验证效果截图/旧实现位置；当前仓库无 `mix-blend-mode`。
6. **Supabase**：确认按现状不引入（本地优先 + Fastify/SQLite），避免误建后端。

---

## 13. 审计交付对照

| 要求 | 本报告位置 | 状态 |
|---|---|---|
| 资产清单 | §2 | 完成 |
| 页面地图 | §3 | 完成 |
| 组件分类清单 | §4 | 完成 |
| 视觉差异报告 | §5 | 完成 |
| 重复定义报告 | §4.3、§5.3 | 完成 |
| 技术架构报告 | §8.1–8.2 | 完成 |
| Supabase 接口清单 | §0.3、§8.3–8.4 | 完成（结论：不存在） |
| 已完成/待完成模块 | §3.2 | 完成 |
| 重建风险清单 | §9 | 完成 |
| 下一阶段计划 | §11 | 完成 |

---

## 14. 未验证项与限制

- 未在真机/多厂商 Android 上验证通知中心、后台调度与 WebView 兼容性。
- 未对 Android 内置旧 Web 构建做逐页运行时复验，仅确认其与当前 Web 构建不同源。
- 本轮未启动浏览器逐页点击；完成度基于源码、路由、服务层、现有 e2e 与截图交叉验证。
- 未做性能基准（首屏、长列表、动画掉帧）与可访问性全量扫描。
- Sketch 中隐藏的辞书/AI-CHAT 组仅解析结构，未做像素级视觉还原比对。
- 未审计服务端数据库内容与真实数据质量，仅核对接口与 schema。

# TAPIN 全站重建 · Phase 0 设计资产与代码审计

> 日期：2026-11-30
> 事实源：`/workspace/.uploads/1740fa68-98d4-449e-b08f-5743c9b86ecf_TAPIN UI.sketch`（ZIP 解包至 `/tmp/tapin-sketch`）
> 方法：直接解析 `pages/aRp7Z9tNU4uxu5qRuoG6t.json`，读取图层树、frame、fills、borders、rotation、attributedString，不使用预览图猜测。

---

## 1. Sketch 画板清单（实测）

| 画板/组 | 尺寸 | 说明 |
|---|---:|---|
| `首页` artboard | 1920×1080 | 背景 `#f5f5f5` + 6 条 -135° 对角彩带 |
| `学习页` artboard | 1920×1080 | 题目卡、四宫格选项、Combo、跳过 |
| `TAPIN` group | 120×1080 | 收起导航 |
| `导航栏（展开` group | 210×1080 | 展开导航（文字层） |
| `辞书` group | 900×1080 | 辞书浮层（两个功能页签） |
| `AI/CHAT` group | 1087×714 | AI/CHAT 悬浮窗口 |

其他业务页面没有 Sketch 画板；按任务书只能检查现有实现与历史设计，不伪造设计稿依据。

---

## 2. 视觉事实（Sketch 实测）

### 2.1 色彩

| 用途 | 色值 |
|---|---|
| 纸面 | `#f5f5f5` |
| 卡面/导航/浮层 | `#ffffff` |
| 主文字 | `#333333` |
| 次文字 | `#666666` / `#7a7a7a` |
| 辅助文字 | `#999999` / `#cccccc` / `#e0e0e0` |
| 品牌黄 | `#ffeb3b`（主填充）、`#ffe600`（Logo/发送键）、`#f8a900`（Start/标题） |
| 计划卡 | `#a8feff` |
| 笔记卡 | `#ffeb3b` |
| 复习卡 | `#e380ff` |
| 学习卡底框 | `#f2f2f2` |
| 正确绿 | `#52cca7`（标签）/ `#e9ffd6`（悬停）/ `#f8fff2`（底） |
| 错误红 | `#cc5252` / `#ffcfcf` / `#fff2f2` |
| 青 | `#52b8cc` / `#cffffb` / `#f2fffe` |
| 紫 | `#c452cc` / `#e6e6ff` / `#f2f2ff` |
| 跳过 | `#fffcf2` / 悬停 `#fff8e3` / 标签 `#ffeb3b` |
| 导航未选中 | `#cccccc`，部分 `#e0e0e0` |
| 导航选中 | `#7a7a7a` |
| 导航 Hover/选中底 | `#d1d1d1` |
| 分隔线 | `#e0e0e0` / `#cccccc` |
| 对角彩带 | `#f1e0ff #fde0ff #ffebeb #ffdc8a #dcff8a #8aebff` |

### 2.2 排版（attributedString 实测）

| 文本 | 字体 | 字号 | 行高 | 字距 | 颜色 |
|---|---|---:|---:|---:|---|
| TAPIN 字标 | SegoeUI-Light | 144 | 0 | 5 | `#f8a900` |
| Start! | Segoe UI | 36 | 48 | -1 | `#ffffff`，居中 |
| Combo 数字 | Microsoft YaHei | 60 | 79 | 0 | `#333333` |
| COMBO! | MicrosoftYaHeiLight | 24 | 32 | 0 | `#666666` |
| 首页卡标题（计划/笔记/复习） | Microsoft YaHei | 36 | 48 | 0 | `#ffffff` |
| 导航文字 | Microsoft YaHei | 28 | 37 | 0 | `#7a7a7a` 选中 / `#cccccc` 未选中 |
| 题目正文 | MicrosoftYaHeiLight | 36 | 48 | 0 | `#777777` |
| 题型/跳过 | MicrosoftYaHeiLight | 36 | 48 | 0 | `#666666` / `#999999` |
| 单词 | Microsoft YaHei | 28 | 37 | 0 | `#292d32` |
| 假名/释义 | Microsoft YaHei | 18 | 24 | 0 | `#777d84` |
| 词性 | MicrosoftYaHeiLight | 14 | 19 | 0 | `#777d84` |
| 选项 | MicrosoftYaHeiLight | 48 | 64 | 0 | `#666666`（悬停 `#999999`） |
| 辞书标签 | Microsoft YaHei | 24 | 32 | 0 | `#483d63` |
| 辞书输入 | MicrosoftYaHeiLight | 24 | 0 | 0 | `#666666` |
| AI 消息 | SourceHanSans-Regular | 16/18 | 23/26 | 0 | `#3d3d3d` / `#666666` |
| 群成员小字 | SourceHanSans-Regular | 10/12 | 14/17 | 0 | `#3d3d3d` / `#666666` |
| 聊天记录标题 | MicrosoftYaHeiLight | 20 | 27 | 0 | `#3d3d3d` |

字体族以 `Microsoft YaHei` / `MicrosoftYaHeiLight` / `SourceHanSans-Regular` / `Segoe UI` 为主。字距除字标 `5`、Start `-1`、部分数字 `-1` 外均为 `0`。

### 2.3 首页几何（1920×1080）

- 背景纹理：3190×1876，6 条 1920×163 矩形，统一 `-135°`，溢出裁切。
- 交互栏：`0,409 1920×280`；底部灰条 `0,47 → 1920×190`，色 `#e6e6e6`。
- 计划卡：`580,29 289×223`（绝对 y438），`#a8feff`；图标 `85,72 120×80`。
- 笔记卡：`850,29 289×223`（绝对 y438），`#ffeb3b`。
- 复习卡：`1465,30 289×223`（绝对 y439），`#e380ff`。
- Start：`1108,0 380×280`（绝对 y409）；外层白 380×280，内层 `10,10 360×260` `#f8a900`；悬停态 `420×320`（`-17,-18`）。
- 标题 TAPIN：`736,159 403×192`，`#f8a900`。
- 卡标题：计划 `109,162 72×48`、笔记 `105,162`、复习 `112,159`，均 36/48 白色。

### 2.4 学习页几何

- 题目卡：`505,110 1059×440`；底框 `0,53 1059×387` `#f2f2f2`，内白 `20,20 1019×347`，左黄条 `20,20 5×347` `#ffeb3b`。
- 题头：单词 `40,93 372×64`；单词 28/37 `#292d32`，假名 18/24，题型 36/48，分隔线 `0,62 300×2 #ccc`。
- 题目正文框：`30,167 999×238`，白底；文字 `20,5 959×96`，36/48 `#777`。
- 跳过：`818,346 221×64`，`#fffcf2`，悬停 `#fff8e3`，左标签 `3×64 #ffeb3b`。
- 选项组：`654,578 762×240`；四卡 317×102，2×2；列间距列 445，行间距行 3/135/138（视觉 36px gutter）。
- 选项左标签条 5px：红 `#cc5252`、绿 `#52cca7`、青 `#52b8cc`、紫 `#c452cc`。
- Combo：`1254,193 250×80`；白底 `0,2 250×70`；数字 60/79 `#333`，标签 24/32 `#666`。

### 2.5 导航几何

收起 120px：
- 白底 120×1080；Logo `25,37 80×80`。
- 首页命中区 `0,255 100×100`（图标内容 `30,20 60×66`）。
- 辞书命中区 `0,365 100×100`（图标 `30,385 50×60`）。
- AI/CHAT 命中区 `0,475 100×100`（图标 `30,506 50×39`）。
- 社区命中区 `0,585 100×100`（图标 `29,600 63×64`）。
- 设置命中区 `0,960 100×100`（图标 `32,987 46×46`）。
- 选中/悬停底 `100×100 #d1d1d1`；当前页标签 `10×100 #7a7a7a` 贴左。

展开 210px：
- 命中区宽 200，左对齐 `x=0`，高 100。
- 图标仍在 `x≈30`；文字基线区 `x≈84–114`，28/37。
- 文字选中 `#7a7a7a`，未选中 `#cccccc`。
- 同一命中区同时绘制 `悬停/选中反馈 #d1d1d1` 与 `当前页标签 #7a7a7a`，说明选中态由左侧 10px 竖条 + 深灰文字共同表达。

Logo 矢量（80×80 组）：黄色 `#ffe600` 上横条两段 + 竖条，灰色 `#d1d1d1` 斜条；原始组比例 80×80，可无损放大到 300×300。

### 2.6 辞书浮层几何

- 900×1080 白底；功能框 `204,6 608×1080`。
- 顶部页签高 81：`辞书查询/更换` 306 宽、`查词/翻译/AI联网查询` 299 宽；标签底线 5px `#e0e0e0`/`#cccccc`。
- 语言切换 `0,0 603×70`；辞书列表区 `0,81 608×999`。
- 背景含 `#dcff8a`、`#8affd6` 对角条带。

### 2.7 AI/CHAT 窗口几何

- 1087×714 白底。
- 顶栏 1087×64；右侧功能 `914,17 150×30`（邀请/成员/配置，各 30×30）。
- 会话管理 `11,116 50×260`：会话 50×50，间距 20；添加会话 `0,210 50×50`。
- 对话框 `119,103 869×568`；输入框 `0,488 720×80`；发送 `740,488 129×80`，右侧 9px 黄条 `#ffe600`。
- 用户气泡黄 `#ffeb3b`，他人气泡 `#cccccc`，AI 气泡 `#ebebeb`（AI 标记在左侧 22×32）。
- AI 配置为 400×600 浮层：官方配置/自行添加模型/确认。
- 成员管理 360×480 右侧面板；邀请面板 280×100。

---

## 3. 现有代码基线

- React 19 + Vite 6 + TS strict；**尚未安装 framer-motion**。
- 路由 25 条，全部在 `src/App.tsx`；`/ai` 与 `/community` 仍为两个一级页。
- 布局 `src/ui/AppFrame.tsx`：216px 左侧 rail + 64px topbar + 移动 dock + 抽屉，**与 Sketch 120/210 导航冲突，整体退役**。
- 组件 `src/ui/primitives.tsx` / `Icon.tsx`：旧 `tp-` 表现层，退役；业务页不得继续引用。
- 样式 `src/styles/ui.css` 聚合 6 个 CSS 文件，退役；新样式按 `styles/ds`、`styles/pages` 重建。
- `src/styles/tokens.css` 已含 Sketch 实测色板与 120/210 变量，可作为新 Token 基底，但需正式分组并移除深色主题遗留（本轮视觉基准为白底）。
- 业务层 `src/lib/*` 保留：`auth.tsx`、`dict.ts`、`srs.ts`、`study.ts`、`supabase.ts`、`utils.ts`。数据库、认证、Edge Function、API 契约本阶段不改。
- 现有页面行数：Account 1047、Ai 391、Auth 390、Community 564、Dictionary 675、Home 303、Notes 874、Study 1030。全部重写表现层。

### 3.1 业务保留边界

保留并迁移：
- Supabase 认证会话、Profile、RequireAuth。
- 学习计划 `ensurePlan/savePlan/getPlanDays`、队列 `buildQueue`、会话 `startSession/gradeCard/finishSession/abandonSession`、统计 `getDailyStats/getTodayStat`、结果 `getSessionResult`。
- SRS `schedule`、`Grade`、`ReviewState`。
- 辞书 `loadDictionary/searchEntries/getEntry/LEVELS/posLabel` 与 `/data/dictionary-v1.json`。
- 笔记、自定义词、隐藏词、聊天室、AI 配置、成员/邀请、通知等现有 Supabase 调用与数据契约。
- `/welcome`、`/auth/*`、`/overview`、`/status` 功能。

退役：
- 旧 AppFrame、旧 primitives/Icon、旧 `styles/ui/*`、旧页面布局与旧动效。
- `/ai` 与 `/community` 两个一级入口的拆分方式；合并为同一 AI/CHAT 工作区（`/community*` 重定向到 `/ai` 的房间视图）。
- 旧主题切换（Sketch 无深色基准）；保留 `prefers-reduced-motion` 与体验等级。

### 3.2 信息架构映射（以 Sketch 5 个导航项为准）

| 导航项 | 主路由 | 子路由/入口 |
|---|---|---|
| 首页 | `/home` | `/study`、`/review`、`/plan`、`/result/:id`、`/notes`、`/profile` |
| 辞书 | `/dictionary` | `/dictionary/:dictId`、`/word/:wordId`、`/custom`、`/hidden`、`/extras/:id` |
| AI/CHAT | `/ai` | AI 对话 + 会话/房间视图 |
| 社区 | `/ai?tab=rooms` | 同一工作区的聊天室/成员/邀请；`/community*` 重定向 |
| 设置 | `/settings` | 二级菜单：账号/个人资料/学习系统/视觉与动效/声音/通知 |

个人中心 `/profile` 从首页头像与设置进入；统计并入个人中心。学习/复习/计划/结果从首页四区进入，保持 Sketch 首页的四个核心入口。

---

## 4. Sketch 与现有实现差异清单

| 项 | Sketch | 现有实现 | 处理 |
|---|---|---|---|
| 导航宽度 | 120 / 210 | 216 rail + topbar | 重建弹性导航 |
| 首页 | 1920×1080 非对称四卡 + 144px TAPIN | 横向 Dashboard 卡片 | 重建 |
| 学习页 | 1059×440 题卡 + 762×240 四宫格 | 旧 SM-2 自评按钮 | 重建四宫格 + 连续释义 |
| 辞书 | 900×1080 浮层、页签 | 全屏页面 | 桌面浮层 / 移动路由 |
| AI/CHAT | 1087×714 窗口，房间/成员/AI 配置 | `/ai` 与 `/community` 分开 | 合并工作区 |
| 设置 | 导航入口 + 二级菜单 | 单页长列表 | 二级菜单 |
| 主题 | 仅白色基准 | 深色切换 | 退役深色切换，保留减少动效 |
| 圆角/阴影 | 0–5px，主阴影 `0 2px 4px rgba(0,0,0,.25)` | 8–16px 圆角较多 | 收敛几何 |

---

## 5. 动效参数状态（严格区分已核实/历史）

**Sketch 可核实：** 无时间轴信息，Sketch 只提供静态状态（默认/悬停/选中）。

**任务书明确给出的参数（作为规范执行）：**
- 导航展开宽度 210 / 收起 120；文字淡入“约 0.5 秒，实施前核对原始时序”。
- 学习：题目分批 340ms、答题反馈 320ms、Combo 380ms。
- 释义：答题后至少 260ms、退出 190ms。
- 辞书结果逐项 30ms。
- 开屏 2–3s。
- Motion Tokens：Press 90 / Hover 240 / Navigation 320–450 / Component 300–500 / Page 450–700。

**历史记录但未在代码/Sketch 中核实：** 文字淡入 0.5s 的精确值、焦点 10–15° 摆动频率、Logo 2–3px 微位移。本轮按任务书要求实现为可调 Token，并在交付报告中标注“任务书给定/历史记录”，不写成 Sketch 实测。

---

## 6. 实施顺序

1. 安装 `framer-motion`，建立 `src/motion/*` 与体验等级（完整/简洁/关闭 + prefers-reduced-motion）。
2. 建立 `src/design-system/*`：Color/Typography/Spacing/Radius/Shadow/Component/Motion Token 与基础组件。
3. 重建 Shell：120/210 弹性导航、品牌 Logo、全局背景彩带、页面转场、Splash。
4. 重建首页（Sketch 1920 基准，容器查询缩放）。
5. 重建学习/释义/复习/结果（State-driven，不销毁学习 DOM）。
6. 重建辞书浮层、AI/CHAT、词书/笔记、个人中心、设置二级菜单、其余页面。
7. 删除 `src/ui`、`src/styles/ui*` 及旧引用；全站回归、构建、部署、8 类报告。

---

## 7. 未完成/无法核实事项（初始）

- Sketch 无其他业务页面画板，这些页面只能按现有业务与统一 Design System 重建，不能声称“Sketch 一比一”。
- Sketch 未提供 300×300 Logo 独立资产；将按 80×80 原始矢量组等比放大，保持路径比例，不重绘造型。
- 文字淡入 0.5s、10–15° 摆动等历史参数的原始实现文件未找到，按任务书给定值实现并标注来源。

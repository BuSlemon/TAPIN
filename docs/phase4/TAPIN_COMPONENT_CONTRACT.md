# TAPIN 组件契约（C4.2）

> 性质：阶段 4 追加规范 §9.2 交付物。
> 日期：2026-11-21
> 唯一注册表：[COMPONENT_REGISTRY.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/components/COMPONENT_REGISTRY.md)（C-01 ~ C-74）。
> 原则：**沿用既有编号，不另建一套组件体系。** 本文件把 C-xx 映射为 React 组件，并补齐 C4 必需的新组件（C-75 起）。

---

## 1. 分层

| 层 | 定义 | 允许 | 禁止 |
|---|---|---|---|
| L0 基础 | 无业务语义的视觉原语 | Token、状态、a11y、事件 | 读取 store、调用 domain、发请求 |
| L1 复合 | 由 L0 组合出的交互单元 | 受控状态、键盘、组合 a11y | 直接读写存储、写评分规则 |
| L2 业务 | 绑定领域数据/动作 | 调用 hooks/services、展示领域结果 | 重新实现领域规则、直接访问 Dexie |
| L3 页面 | 组装 L1/L2 + 布局 | 路由参数、页面级编排 | 私有色值/时长、复制组件 |

依赖方向只能向下；L2 不得 import L3；L0 不得 import L1 以上。

---

## 2. 编号映射（既有 74 个）

### 2.1 外壳与导航

| ID | React 组件 | 层级 | 关键 props | 状态 | 备注 |
|---|---|---|---|---|---|
| C-01 | `AppShell` | L2 | `skeleton: 'S1'\|'S2'\|'S3'` | — | 对应 `.phone/.viewport/.screen`；安全区统一 |
| C-02 | `StatusBar` | — | — | 已移除 | 模拟手机状态栏随通知重构删除，不得恢复 |
| C-03 | `BottomNav` | L2 | `active`、`items`、`onNavigate` | default/pressed | 五项固定，禁止页面自定义第六项 |
| C-04 | `PageHead` | L1 | `title`、`meta`、`action`、`onBack` | default/with-meta/with-back | 唯一标题实现 |
| C-05 | `BrandHead` | L1 | `title`、`onSettings` | — | 首页/词书等 |
| C-06 | `ScrollViewport` | L1 | `bleed`、`onEndReached` | scrolling | 见 C-77 合并 |
| C-07 | `BottomActions` | L1 | `children`、`sticky` | — | 沉浸页底部操作 |
| C-08 | `BackButton` | L0 | `onClick`、`label` | hover/pressed/focus | 热区 ≥44px |

### 2.2 容器与信息

| ID | React 组件 | 层级 | 关键 props | 状态 | 备注 |
|---|---|---|---|---|---|
| C-10 | `Card` | L0 | `tone: plain\|accent\|answer` | default/selected | 切角容器 |
| C-11 | `SectionTitle` | L0 | `title`、`extra` | — | 标题 + 计数/操作 |
| C-12 | `ChipGroup` | L1 | `items`、`value`、`onChange`、`multi` | default/selected/disabled | `aria-pressed` 必须同步 |
| C-13 | `Button` | L0 | `variant`、`size`、`loading`、`disabled` | default/hover/pressed/focus/disabled/loading | 禁止页面私有按钮 |
| C-14 | `ListRow` | L1 | `leading`、`title`、`subtitle`、`trailing`、`onClick` | default/hover/pressed/selected/disabled | 可点/只读两态 |
| C-15 | `EmptyState` | L0 | `variant: empty\|error\|no-result`、`action` | — | 必须有出口 |
| C-16 | `StatBlock` | L1 | `size: hero\|mini`、`value`、`label` | — | 数字用 `--t-font-num` |
| C-17 | `Meter` | L0 | `value`、`max`、`size`、`tone` | — | `role="progressbar"` |
| C-18 | `BarChart` | L1 | `data`、`max`、`label` | empty | 无交互柱状/横条 |
| C-19 | `GradeBadge` | L1 | `grade`、`size` | — | grade/tone 来自 domain/scoring |
| C-20 | `MetaRow` | L0 | `label`、`value` | — | 键值信息 |

### 2.3 学习与结算

| ID | React 组件 | 层级 | 关键 props | 状态 | 备注 |
|---|---|---|---|---|---|
| C-30 | `SessionTopBar` | L1 | `combo`、`onBack`、`onAdjust`、`onEnd` | default | 退出需确认 |
| C-31 | `SessionProgress` | L1 | `current`、`total`、`marks` | — | 正误标记 |
| C-32 | `PromptBlock` | L1 | `prompt`、`reading`、`mode` | choice/input/listen | 题型提示 |
| C-33 | `WordStage` | L1 | `word`、`reading`、`sentence`、`mode` | word/sentence | 学习与词条共用 |
| C-34 | `AnswerOption` | L1 | `label`、`state`、`disabled`、`onSelect` | default/selected/correct/wrong/disabled | 高度 ≥56，键盘 1–4 |
| C-35 | `AnswerInput` | L1 | `value`、`onChange`、`onSubmit`、`state` | default/correct/wrong/disabled | 提交锁 |
| C-36 | `AnswerFeedback` | L1 | `correct`、`answer`、`meaning`、`combo` | correct/wrong/hint | aria-live |
| C-37 | `ComboIndicator` | L1 | `value`、`milestone` | idle/active/milestone | 只读领域值 |
| C-38 | `ResultPanel` | L2 | `settlement`、`onRetry`、`onHome`、`onExtra` | normal/extra | 只展示，不计算 |
| C-39 | `ExtraStagePanel` | L2 | `eligible`、`onStart` | locked/eligible/playing | 资格来自域层 |

### 2.4 词条与 AI

| ID | React 组件 | 层级 | 关键 props | 状态 | 备注 |
|---|---|---|---|---|---|
| C-40 | `WordHero` | L2 | `word`、`onSpeak`、`onFav` | default/faved | 日文字体 |
| C-41 | `SenseList` | L1 | `senses` | — | 词性分组 |
| C-42 | `ExampleBlock` | L1 | `source`、`translation`、`highlight` | default/highlight | — |
| C-43 | `WordMeta` | L1 | `rows` | — | 来源/标签/掌握度 |
| C-44 | `GrammarCard` | L1 | `pattern`、`detail` | collapsed/expanded | 展开需 `aria-expanded` |
| C-45 | `ParticleCard` | L1 | `items` | — | 助词分组 |
| C-46 | `AudioControl` | L2 | `src`、`onEnded` | idle/playing/error | 播放失败不阻塞 |
| C-47 | `TokenizedSentence` | L2 | `tokens`、`activeIndex`、`onSelect` | — | 保留汉字，不拆假名 |

### 2.5 通知与浮层

| ID | React 组件 | 层级 | 关键 props | 状态 | 备注 |
|---|---|---|---|---|---|
| C-50 | `NotificationBell` | — | — | 已移除 | 随 C-02 删除；通知入口由「我的」、首页卡片与 `/notifications` 提供 |
| C-51 | `HeadsUpCard` | — | — | 已移除 | 页内浮卡不得冒充系统通知 |
| C-52 | `NotificationDrawer` | — | — | 已移除 | 正牌通知中心保留为页面 P-12（`/notifications`） |
| C-53 | `NotificationCard` | L2 | `item`、`onAction` | — | **C4 占位** |
| C-54 | `NotificationOption` | L1 | 同 C-34 | — | **C4 占位** |
| C-55 | `Sheet` | L1 | `open`、`onClose`、`title` | closed/opening/open/closing | 焦点陷阱 |
| C-56 | `Toast` | L1 | `tone`、`message`、`duration` | entering/visible/leaving | 最多 3 条 |

### 2.6 表单、复习、计划

| ID | React 组件 | 层级 | 关键 props | 状态 | 备注 |
|---|---|---|---|---|---|
| C-60 | `SettingRow` | L1 | `label`、`description`、`control` | — | 设置/计划共用 |
| C-61 | `Switch` | L0 | `checked`、`onChange` | on/off/disabled | `role="switch"` |
| C-62 | `Stepper` | L0 | `value`、`min`、`max`、`step`、`onChange` | — | 长按连续调整 |
| C-63 | `Range` | L0 | `value`、`onChange` | — | `aria-valuetext` |
| C-64 | `SearchField` | L1 | `value`、`onChange`、`placeholder` | default/focus | 250ms 去抖 |
| C-65 | `ReviewStats` | L2 | `due`、`overdue`、`learned` | — | — |
| C-66 | `ReviewFilter` | L1 | `value`、`onChange` | — | 到期/易错/重点/全部 |
| C-67 | `ReviewRow` | L2 | `word`、`mastery`、`dueAt` | — | — |
| C-68 | `PlanHero` | L2 | `today`、`week` | — | — |
| C-69 | `PlanStepper` | L1 | 同 C-62 + `label` | — | — |
| C-70 | `WeekdayPicker` | L1 | `value`、`onChange` | — | 多选 |
| C-71 | `TextSetting` | L1 | `value`、`onSave` | default/editing/error | — |
| C-72 | `LanguageSwitch` | L1 | `value`、`onChange` | — | — |
| C-73 | `PlanRecordRow` | L1 | `date`、`summary` | — | — |
| C-74 | `ReviewDock` | L1 | `count`、`onStart` | — | 离开页面即销毁 |

---

## 3. C4 新增组件（C-75 ~ C-85）

| ID | 组件 | 层级 | 职责 | 关键 props | 必须状态 | 禁止 |
|---|---|---|---|---|---|---|
| C-75 | `PageShell` | L2 | 统一 S1/S2/S3 骨架、安全区、滚动区 | `skeleton`、`head`、`children`、`footer` | — | 页面自建 padding/导航 |
| C-76 | `PageTransition` | L1 | 路由级转场容器 | `direction`、`token`、`children` | entering/active/leaving | 页面内再写转场 |
| C-77 | `ListViewport` | L2 | 列表管线 + 双选择 + 空态 | `items`、`criteria`、`renderRow`、`onSelect` | loading/empty/error/ready | 页面自写 filter/sort |
| C-78 | `FilterBar` | L1 | 搜索 + 排序 + 分组 + 匹配数 | `criteria`、`onChange`、`sortOptions`、`groupOptions` | default/filtered/empty | 各页私有筛选 UI |
| C-79 | `ContextMenu` | L1 | 列表项菜单（右键/长按） | `items`、`open`、`onClose` | closed/open | 阻断底层滚动 |
| C-80 | `AccuracyRing` | L1 | 结算准确率圆环 | `value`、`delay`、`duration` | idle/animating/done | 自行计算准确率 |
| C-81 | `GradeReveal` | L1 | 评级揭晓编排 | `grade`、`tone`、`delay` | hidden/revealing/shown | 修改评级 |
| C-82 | `OverlayHost` | L2 | 覆盖层状态机与焦点管理 | — | `open(id)`、`close()` | 同时存在多个互斥层 |
| C-83 | `ShortcutHint` | L0 | 键盘提示标签 | `keys`、`label` | — | 移动端强制显示 |
| C-84 | `NotifySurface` | L2 | 通知表现层占位（浮卡/抽屉） | `mode`、`open`、`onClose` | placeholder | 定时器、假题、假历史 |
| C-85 | `WordPreview` | L2 | 词条轻预览（列表长按/悬停） | `wordId`、`open`、`onClose` | loading/ready/error | 预览内直接学习提交 |

新增理由：C-75~C-85 解决的是“统一骨架 / 统一管线 / 统一编排 / 统一浮层”，不是新产品功能。任何一个若在 4.3 被证明可由既有组件组合，则合并回既有编号，不保留重复实现。

---

## 4. 通用契约

### 4.1 Props 与类型

- 全部组件使用显式 `interface XxxProps`；禁止 `any`、`@ts-ignore`。
- 变体用联合类型，不用任意字符串：`variant: 'primary' | 'ghost' | 'danger' | 'icon'`。
- 禁止透传 `style` 覆盖颜色/字号/时长；仅允许布局微调且需注释理由。
- 受控组件必须提供 `value` + `onChange`；非受控仅限一次性表单（如搜索草稿）。

### 4.2 状态矩阵（所有交互组件必须实现）

`default / hover / pressed / focus-visible / disabled / loading / error`；列表/选项额外 `selected`；容器额外 `empty`。

缺任一状态视为未完成，不得以“默认态看起来正常”通过验收。

### 4.3 可访问性

1. 可点元素用 `button`/`a`，禁止 `div onClick`。
2. 图标按钮必须有 `aria-label`；纯装饰 `aria-hidden`。
3. 选中态 `aria-pressed`/`aria-selected` 与视觉同步。
4. 覆盖层：`role="dialog"` + `aria-modal` + 焦点陷阱 + 关闭后焦点归还。
5. 反馈：`aria-live="polite"`（正确/错误），错误提交 `assertive`。
6. 键盘：Tab 顺序符合视觉顺序；方向键在列表内移动；Esc 关闭/返回。
7. 触控目标 ≥44×44；视觉可小于热区。

### 4.4 数据边界

- L0/L1 不 import `database/`、`services/`、`stores/`。
- L2 通过 hooks 取数；组件内不出现 SQL/Dexie 查询。
- 任何评分、评级、SRS、结算数值只从 `domain/` 读取。
- 组件不得缓存业务真相；缓存归 TanStack Query 或 store。

### 4.5 样式

- 只引用 Token；禁止 hex/rgb 字面量（几何层除外，且须来自 Token）。
- 组件样式与组件同名文件；跨页复用不得复制 CSS。
- 不使用 `!important`；不覆盖第三方库的全局样式。

### 4.6 测试

每个组件至少：渲染（默认/空/错误）+ 一个交互 + 一个键盘路径。C4 出口时 L0/L1 覆盖率不低于 70%，L2 关键路径 100% 有测试。

---

## 5. 实现优先级（4.3）

| 顺序 | 组件 | 原因 |
|---|---|---|
| 1 | C-13、C-10、C-14、C-17、C-15、C-04、C-03、C-75、C-76 | 所有页面的地基 |
| 2 | C-82、C-55、C-56、C-79、C-78、C-77 | 浮层与列表管线 |
| 3 | C-34、C-35、C-36、C-37、C-31、C-30 | 学习闭环 |
| 4 | C-19、C-80、C-81、C-38、C-39 | 结算 |
| 5 | C-40~C-47、C-64~C-74 | 词条/复习/计划 |
| 6 | C-50~C-54、C-84 | 通知占位 |

C-83 可延后到快捷键实装时；C-85 可延后到词书稳定后。

---

## 6. 禁止清单

| 禁止 | 说明 |
|---|---|
| 页面私有按钮/卡片/选项 | 必须复用 C-13/C-10/C-34 |
| 组件内写业务规则 | 评分/SRS/题型/结算只在 domain |
| 复制组件改皮 | 用 variant，不 fork |
| 用 `div` 模拟按钮 | 可访问性 |
| 用颜色单独表达状态 | 必须叠加图标/文字/形状 |
| 在 L0/L1 里发请求 | 分层破坏 |
| 新增无编号组件 | 必须先登记注册表 |

## 7. 结论

C4 组件工作的验收口径是：**同一职责只有一个实现，同一状态在所有页面表现一致，所有数值来自 domain。** 新组件只允许 C-75~C-85，且必须证明不可由既有组合替代。

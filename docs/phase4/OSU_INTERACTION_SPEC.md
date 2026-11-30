# OSU 交互规范研究（TAPIN 阶段 4.1 · 只读）

> 研究日期：2026-11-21（Asia/Shanghai）
> 上游文档：`OSU_FRONTEND_ANALYSIS.md`（页面与布局）、`OSU_SOURCE_CODE_MAP.md`（源码行号）、`VOCAB_LEARNING_PRODUCT_RESEARCH.md`（产品功能）
> 本篇只回答一件事：**osu! lazer 的输入、焦点、连续操作、状态协调与音画同步是怎么工作的**，不涉及 TAPIN 的最终设计定案（属 4.2）。

---

## 0. 证据与限制声明

| 等级 | 含义 | 本篇数量 |
|---|---|---|
| A | 指定资料（社区帖 + 官方更新）直接证明 | 6 条 |
| B | 实际运行客户端观察 | **0 条** |
| C | 公开源码直接证明（有路径 + 行号，快照 2026-11-21 master） | 24 条 |
| D | 多证据推断 | 5 条 |
| E | 尚未验证 | 4 条 |

**必须明确声明的限制：**

1. 本次开发环境**未运行 osu! lazer 客户端**，无 B 级实机手感记录。所有“手感”陈述均来自源码常量 + 社区帖截图/动图 + 官方更新文字，不允许被引用为“实测”。
2. 源码行号仅对 2026-11-21 抓取的 master 快照有效，未记录 commit SHA；跨时间引用需重新抓取。
3. 资料 A 是社区用户帖，**不是**官方开发规范。资料 B 是官方更新说明。
4. 触摸/移动端输入未研究（osu! 移动端为独立构建），本篇只覆盖鼠标 + 键盘。

---

## 1. 输入行为

### 1.1 悬停（Hover）

| 行为 | 事实 | 证据 |
|---|---|---|
| 悬停底色 | `OsuAnimatedButton` 悬停层 `White.Opacity(0.1f)`，即 10% 白覆盖，不是描边、不是放大 | C（`OsuAnimatedButton.cs` L26） |
| 进入/离开时长 | `hover.FadeIn(500, OutQuint)` / `FadeOut(500, OutQuint)` | C（同文件 L103/L109） |
| 禁用态 | `FadeColour(DimColour, 200, OutQuint)`，颜色变暗而非仅降透明度 | C（同文件 L95） |
| 悬停音 | `PlayWithRandomPitch(sampleHover, 0.02)`，随机音高 ±2% | C（`HoverSounds.cs`） |
| 悬停音节流 | **全局**去抖：所有控件共用 `Static.LastHoverSoundPlaybackTime`，间隔不足 `SAMPLE_DEBOUNCE_TIME` 不播 | C（`HoverSampleDebounceComponent.cs`） |
| 去抖毫秒值 | 旧文档记 20ms；`OsuGameBase.cs` 本次未抓取 | **E** |
| 按下时静音 | `e.HasAnyButtonPressed` 为真时直接返回 false → 滚动/拖拽/按住期间不播悬停音 | C（同文件） |
| 悬停提示 | Song Select 列表项悬停显示提示层；社区帖动图可见卡片提升与信息浮层 | A（资料 A 截图，±3–5% 目测，无毫秒值） |

**机制要点（C/D）**：悬停是“低强度、可叠加、可被全局节流”的反馈；它不能触发选中，也不能阻塞点击。悬停音必须在按键按下状态下自动静默，否则列表滚动会变成噪音。

### 1.2 按下 / 释放 / 单击

| 行为 | 事实 | 证据 |
|---|---|---|
| 单击派发 | `OnClick` 在按钮释放且未判定为拖拽时派发；`DragBlocksClick` 默认 `true` | C（`Drawable.cs` L2461、`MouseButtonEventManager.cs` L130） |
| 点击音 | `HoverClickSounds` 播放 `UI/{SampleSet}-select`，`pitchVariation: 0.01`；禁用态用 `-select-disabled` | C（`HoverClickSounds.cs`） |
| 点击音触发范围 | 仅 `buttons.Contains(e.Button)`（默认左键），右键不播 select 音 | C（同文件） |
| 点击音次数 | 每次有效点击播一次，无连击合并 | C（`OsuClickableContainer.cs` L43） |
| 视觉按压 | 资料 A 截图中按钮按下为底色加深/轻微内缩；源码中未发现通用 `ScaleTo` 按压动画（按钮手感动画由具体控件各自实现） | A 目测 + D |

**机制要点（C）**：osu! 的“点击感”主要来自**音效 + 底色瞬时变化**，而不是通用缩放弹跳。这与常见 Web 设计“scale(0.96) 按压”不同，TAPIN 不应无条件套用缩放。

### 1.3 双击

| 行为 | 事实 | 证据 |
|---|---|---|
| 双击阈值 | `DoubleClickTime => 250`（ms） | C（`MouseButtonEventManager.cs` L53） |
| 双击语义 | 双击时第二次按下被标记 `BlockNextClick = true` → **不会连续触发两次单击** | C（同文件 L110-139） |
| 双击复位 | `BlockNextClick` 在一次点击派发后复位 | C（同文件 L132-139） |

**机制要点（C）**：osu! 的双击是“抑制第二次单击”，而不是“额外派发 dblclick 事件”。TAPIN 的答题选项若同时支持单击与双击（例如快速跳过），必须沿用该顺序，否则会一次操作进两步。

### 1.4 拖拽

| 行为 | 事实 | 证据 |
|---|---|---|
| 拖拽阈值 | `ClickDragDistance => 10`（px），位移超过 10px 才判定为拖拽 | C（`MouseButtonEventManager.cs` L58/L92） |
| 拖拽阻止点击 | `DraggedDrawable` 存在且 `DragBlocksClick` 为真时，不派发 Click | C（同文件 L130/L214-216） |
| 失效解绑 | 拖拽对象失效时解绑，避免悬挂引用 | C（同文件 L231-235） |
| 滚动条拖动 | 拖动滚动条走 `DistanceDecayOnAbsoluteScroll` 的 `ScrollTo`，与滚轮共用同一衰减体系 | C（`OsuScrollContainer.cs` L72） |

### 1.5 滚轮与滚动

| 行为 | 事实 | 证据 |
|---|---|---|
| 目标位置 | `Target = Clamp(value, ClampExtension)`，允许越界 500px 后回弹 | C（`ScrollContainer.cs` L90/L478） |
| 滚动衰减 | `DistanceDecayScroll = 0.01`；拖拽 `0.0035`；跳转 `0.01` | C（同文件 L100-110） |
| 速度截断 | `velocity_cutoff = 0.1`，低于该速度直接停 | C（同文件 L378） |
| 滚动条尺寸 | 宽 10、内边距 3 | C（`OsuScrollContainer.cs` L32-33） |
| 滚轮期间悬停音 | 不播（按键状态判据覆盖滚轮） | C（`HoverSampleDebounceComponent.cs`） |
| 惯性与回弹 | 社区帖动图可见列表“甩动后缓停 + 越界回弹” | A 目测（无毫秒值） |

### 1.6 长按

| 行为 | 事实 | 证据 |
|---|---|---|
| 长按揭示背景 | `REVEAL_BACKGROUND_DELAY = 200`（ms）——存在 200ms 揭示延迟常量 | C（`SongSelect.cs` L884） |
| 完整判定链 | 长按的按下判定与取消条件未在本次抓取文件中定位 | **E** |
| 长按用途 | 资料 A 描述：长按列表项临时揭示谱面背景，松开恢复 | A（社区帖文字 + 动图） |
| 背景取图延迟 | 面板离场 50ms 后才取背景，离场即 `Cancel()` | C（`PanelBeatmapSet.cs` L202/L215-217） |

**机制要点（C+A）**：长按是**临时态**（按住生效、松开回退），不是“长按切换开关”。实现上必须绑定 pointerup/pointercancel/leave 三条释放路径，否则会残留揭示态。

### 1.7 右键

| 行为 | 事实 | 证据 |
|---|---|---|
| 右键菜单接管 | `SongSelect` 整屏被 `OsuContextMenuContainer` 包裹，右键菜单由容器统一接管 | C（`SongSelect.cs` L193） |
| 容器实现 | `OsuContextMenuContainer.cs` 本次 404，菜单项构建与关闭策略未取证 | **E** |
| 菜单内容 | 资料 A 截图显示谱面右键菜单含 Mod、收藏、编辑、删除等条目 | A 目测 |
| 右键不播 select 音 | 仅左键集合触发 click 音 | C（`HoverClickSounds.cs`） |

### 1.8 键盘焦点与键盘导航

| 行为 | 事实 | 证据 |
|---|---|---|
| 焦点唯一 | `FocusedDrawable` 单一焦点 + `FocusedDrawableThisClick` 区分“本次点击获得的焦点” | C（`InputManager.cs` L51/L57） |
| 焦点变更 | `ChangeFocus` 先清空再设置；在 `OnFocusLost` 内再改焦点会抛异常（防止重入） | C（同文件 L407-434） |
| 焦点优先级 | 先收集子级队列，再将焦点元素 `Remove` 后 `Add`（移到末尾），随后 `inputQueue.Reverse()` → 焦点元素**最高优先级** | C（同文件 L601-647） |
| 键盘选择 vs 实际选择 | 轮播维护 `keyboardSelection` 与 `selection` 两条独立状态；键盘选择被过滤器移除时返回 `null`，不清空实际选择 | C（`BeatmapCarousel.cs` L476-479/L696） |
| 返回可见性 | 屏幕挂起时置 `VisuallyFocusSelected = true`，保证返回后选中项仍在视野内 | C（`SongSelect.cs` L703-711、`BeatmapCarousel.cs` L764） |
| 方向键 | 由 `Carousel` 基类承担，本次未获取（404） | **E** |
| 快捷键对齐 | 官方更新说明：键盘导航调整为与 stable 一致 | A（资料 B） |

**机制要点（C）**：焦点必须“最后处理”才不会被父容器吞掉；键盘选择是**光标**，不是**选中**。TAPIN 的列表如果用单一 `selected` 状态兼任二者，会出现“键盘滑过一个词就触发加载”的缺陷。

### 1.9 页面切换期间的操作

| 行为 | 事实 | 证据 |
|---|---|---|
| 转场归属 | `ScreenStack` 只负责 `OnEntering/Suspend/Expire`，不定义淡入淡出 | C（`ScreenStack.cs` L117/L179-180） |
| 离场拦截 | `OnExiting` 返回 `true` 可阻止退出（用于确认/保存） | C（`OsuScreen.cs` L238-258） |
| 离场音效 | 仅在退出序列最后一屏播 `sampleExit`，避免连退时音效堆叠 | C（同文件） |
| 返回热区 | 官方更新：返回按钮热区扩展到屏幕角落 | A（资料 B） |
| 退出 mod 选择后状态 | 官方更新：从 mod 选择退出后 Play 按钮短暂不可用，防止重复进入 | A（资料 B） |
| 转场期间重复触发 | 无公开说明；源码层靠 `OnEntering` 后才挂载输入 | D |

### 1.10 其他输入

| 行为 | 事实 | 证据 |
|---|---|---|
| 删除谱面 | `OnKeyDown` 只处理 `Key.Delete` 且需 `Shift`，其余交还基类 | C（`SongSelect.cs` L1075-1093） |
| 随机选图 | `NextRandom` / `PreviousRandom` 返回 bool 表示是否有结果 | C（`BeatmapCarousel.cs` L984/L1122） |
| 搜索输入 | 专用 `SongSelectSearchTextBox`，筛选延迟 `filter_delay = 250`ms | C（`SongSelect.cs` L883） |
| 选择防抖 | `SELECTION_DEBOUNCE = 150`ms；难度计算防抖同为 150ms | C（同文件 L70/L77） |

---

## 2. 连续操作与状态协调

### 2.1 动画中断与替换

| 事实 | 说明 | 证据 |
|---|---|---|
| 分组 | 每个 `TargetGrouping` 一个 tracker；默认一个属性一组 | C（`Transformable.cs` L103-136） |
| 同组替换 | 同组后加入的变换替换先前**未完成**变换 | **D**（Tracker 源码本次未读） |
| 多属性共享组 | 覆写 `TargetGrouping` 可让位移+透明度共享一组，从而同步打断 | C（`Transform.cs` L56） |
| 循环动画 | 波形容器等用 `Loop`/`Schedule` 自行管理生命周期 | C（`WaveContainer.cs`） |

**机制结论**：osu! 不是“每个动画各跑各的”，而是由分组决定谁打断谁。TAPIN 若用 CSS transition，必须为同一元素的同一属性只保留一个过渡来源，否则出现“快速悬停两次，透明度跳变”。

### 2.2 快速切换 / 连续操作

| 场景 | osu! 的处理 | 证据 |
|---|---|---|
| 列表快速上下选择 | 150ms 选择防抖 + `VisuallyFocusSelected` 保证视野，画面不追每一次按键 | C |
| 搜索连续输入 | 250ms 筛选防抖，输入框即时响应 | C |
| 难度信息计算 | 150ms 防抖，避免每次移动都重算 | C |
| 连续点击同一按钮 | 每次点击均派发（无节流），但双击会抑制第二次 | C |
| 转场中再次进入 | 官方更新用“按钮短暂不可用”兜底，而不是排队 | A |

### 2.3 滚动中选择

| 事实 | 说明 | 证据 |
|---|---|---|
| 面板选中统一出口 | `Selected` / `KeyboardSelected` 变更都走 `updateSelectedState()` | C（`Panel.cs` L260-272） |
| 滚动时不加载背景 | 面板 50ms 延迟取图，离场取消 | C（`PanelBeatmapSet.cs` L202） |
| 选中辉光 | `selectionLayer` 使用 `GradientHorizontal(accent → 0)`，选中反馈为横向渐变而非纯色块 | C（`Panel.cs` L326） |
| 滚动中悬停音 | 按键状态时不播，避免滚动噪音 | C |

### 2.4 背景与内容同步

| 事实 | 说明 | 证据 |
|---|---|---|
| 背景栈 | 屏幕进场 Push 自有背景，退场仅当自己是栈顶才 Exit | C（`OsuScreen.cs` L217-258） |
| 背景延迟 | 列表项背景 50ms 延迟 + 离场取消 | C |
| 参数 | `BackgroundParallaxAmount => 1`；结算背景模糊 `BACKGROUND_BLUR = 10` | C |
| 背景切换观感 | 社区帖动图：背景随选中项切换并带视差 | A 目测 |

### 2.5 多动画并行

| 事实 | 说明 | 证据 |
|---|---|---|
| Wave 容器 | 显示 800ms（OutSine）、隐藏 500ms（InSine），内容 `MoveToY(0, 800, OutQuint)` | C（`WaveContainer.cs` L19-128） |
| 未加载时跳过 | `PopIn/PopOut` 在未加载时长为 0，**跳过动画**（不播 0 帧闪烁） | C（同文件 L184-188） |
| 结算面板 | 尺寸 200ms、顶层延迟 100ms、内容淡入 50ms，分层错时 | C（`ScorePanel.cs`） |

### 2.6 弹窗 / 侧栏协调

| 事实 | 说明 | 证据 |
|---|---|---|
| 覆盖层基类 | `OverlayContainer : VisibilityContainer`，`DragBlocksClick => false` | C（`OverlayContainer.cs` L13/L44） |
| 隐藏即断输入 | `VisibilityContainer` 隐藏时**同时关闭定位与非定位输入传播** | C（`VisibilityContainer.cs` L62-63） |
| 显示状态机 | `State` 单一 Bindable，`Show/Hide/Toggle` 三入口 | C（同文件 L50-60） |
| 主菜单覆盖层 | 仅初始态隐藏覆盖层（`Buttons == null || State == Initial`） | C（`MainMenu.cs` L56） |
| 通知瞬态 | `Transient` 通知只做 toast，不进历史 | C（`Notification.cs` L50） |

**机制要点（C）**：osu! 用“单一可见性状态机 + 隐藏即断输入”解决弹窗与页面的争抢，而不是靠层级 z-index 猜。TAPIN 的确认弹窗、通知抽屉必须共用同一套可见性状态机。

---

## 3. 音效与视觉同步

| 场景 | osu! 做法 | 证据 |
|---|---|---|
| 悬停 | 随机音高 ±2%，全局去抖，按键按下时静音 | C |
| 点击/选择 | 随机音高 ±1%，仅左键 | C |
| 禁用点击 | 使用 `-select-disabled` 独立样本 | C |
| 页面离场 | 只在最后一屏播 exit 音，避免堆叠 | C |
| 结算 | 掌声样本按评级选择，`>= B` 才用 legacy 掌声 | C |
| 通知 | 进入 `notification-default`、退出 `overlay-pop-out`，且 PopIn/PopOut 共用去抖（源码注释承认会偶发不播） | C |
| 奖章 | 圆盘淡入、缩放、缎带展开与音效同帧调度 | C |

**TAPIN 约束（不可照搬）**：

1. 不得复制 osu! 的音频素材（版权）。
2. 音效失败必须降级为静音，**不得阻塞**答题判定与页面切换。
3. 音频必须独立于学习引擎：Combo 音高不参与评分。

---

## 4. 必须避免的失败模式（osu! 已处理的）

| 失败模式 | osu! 的防线 | 证据 |
|---|---|---|
| 状态残留 | 可见性单一 Bindable；隐藏即断输入；长按有 release 路径 | C / D |
| 动画重复 | 同组替换；未加载跳过动画 | C/D |
| 组件闪烁 | 防抖（150/250ms）；50ms 延迟取图 | C |
| 页面跳变 | `VisuallyFocusSelected`；屏幕挂起保留背景 | C |
| 操作锁死 | `OnExiting` 可拦截；按钮短暂禁用而非永久禁用 | C/A |
| 布局错乱 | 内部子层有序容器 + 单子约束运行时抛错（显式失败） | C |

---

## 5. TAPIN 交互适配约束（供 4.2 使用，不是最终设计）

| 机制 | 可用性 | 说明 |
|---|---|---|
| 250ms 双击阈值 / 10px 拖拽阈值 | 可直接用 | 属于通用输入阈值，与游戏内容无关 |
| 焦点最后入队 + 键盘选择独立于实际选择 | 可移植 | 词表/词书列表必须保留两个状态 |
| 隐藏即断输入 | 可直接用 | 弹窗、通知抽屉、结算覆盖层共用 |
| 悬停音全局去抖 + 按键静音 | 可移植 | 但 TAPIN 需要独立音量/开关分类 |
| 长按 200ms 揭示 | 需改造 | 词典条目可用“长按预览释义”，但不得引入游戏装饰 |
| 右键菜单 | 需改造 | TAPIN 是 Web 应用，右键菜单可选，不能作为唯一入口 |
| 150/250ms 防抖 | 可直接用 | 检索、筛选、选择共用 |
| 双击抑制第二次单击 | 可直接用 | 答题选项必须避免一次双击进两题 |
| osu! 评级/掌声/音高彩蛋 | **不可用** | 与 TAPIN 舞萌式评级及音效体系冲突 |

---

## 6. 参数速查（阈值与常量）

| 参数 | 值 | 单位 | 证据 |
|---|---|---|---|
| 双击阈值 | 250 | ms | C |
| 拖拽阈值 | 10 | px | C |
| 选择防抖 | 150 | ms | C |
| 难度计算防抖 | 150 | ms | C |
| 搜索筛选防抖 | 250 | ms | C |
| 长按揭示背景延迟 | 200 | ms | C |
| 面板背景取图延迟 | 50 | ms | C |
| 悬停音随机音高 | 0.02 | 比例 | C |
| 点击音随机音高 | 0.01 | 比例 | C |
| 悬停音去抖 | 未验证（旧文档 20） | ms | E |
| 按钮悬停淡入/淡出 | 500 | ms | C |
| 按钮禁用变色 | 200 | ms | C |
| 屏幕淡出 | 300 | ms | C |
| 通知进出 | 600 | ms | C |
| 滚动条宽 / 内边距 | 10 / 3 | px | C |

---

## 7. 缺口清单（不得在 4.2 中被当作已知条件）

| 缺口 | 影响 | 处理方式 |
|---|---|---|
| 无 B 级实机观察 | 无法断言真实手感延迟 | 4.2 只做机制映射；实施阶段在浏览器中实测 TAPIN 自身参数 |
| `Carousel` 基类 404 | 方向键逐项/翻页步长未知 | 不引用，TAPIN 自行定义并写测试 |
| `OsuContextMenuContainer` 404 | 右键菜单关闭策略未知 | 不引用 |
| `SAMPLE_DEBOUNCE_TIME` 未抓取 | 悬停音去抖毫秒未定 | 4.2 由 TAPIN 自定义（建议 20–50ms 区间）并标注为自定值 |
| 长按完整判定链未取证 | 取消条件未知 | 只采用“200ms 延迟 + 三条释放路径”的设计约束 |
| 移动端输入未研究 | 触摸手势方案缺失 | 4.2 明确移动端为后续阶段 |

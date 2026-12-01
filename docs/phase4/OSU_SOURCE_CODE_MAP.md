# OSU 源码地图（TAPIN 阶段 4 · 只读研究）

## 0. 抓取元信息

| 项 | 值 |
|---|---|
| 抓取时间 | 2026-11-21（Asia/Shanghai） |
| 仓库 / 分支 | `ppy/osu`、`ppy/osu-framework`，均 `master` |
| 抓取方式 | `raw.githubusercontent.com/<repo>/master/<path>` 直接 HTTP GET；目录清单由 `github.com/<repo>/tree/master/<dir>` HTML 解析 `"path":"..."` 得到 |
| 成功抓取文件数 | 63（全部 HTTP 200，落盘于本机临时目录后逐文件 `Select-String` 取证） |
| Commit | 未记录具体 SHA，**下文行号仅对本次 2026-11-21 抓取的 master 快照有效** |
| 证据等级 | **C**＝源码直接证明（本次抓取并有行号）；**D**＝多证据推断（本次抓取的结构 + 旧文档交叉）；**E**＝未验证/未获取 |
| 可移植性 | **可移植**＝机制可照搬；**需改造**＝思路可用但依赖 osu 框架体系；**不可移植**＝强绑定 osu 运行时 |

> 已复用旧文档 `docs/osu-lazer-ui-research.md`、`docs/osu-reference-report.md` 中已核实的路径，并对本篇所有带行号的结论做了**至少一次当前抓取核验**。旧文档中已失效路径见 §9。

---

## 1. 页面与场景生命周期

| 主题 | 仓库/路径 | 类/方法 | 观察到的事实 | 可移植性 | 证据 |
|---|---|---|---|---|---|
| 屏幕基类 | osu / `osu.Game/Screens/OsuScreen.cs` | `class OsuScreen` | L44 `HideOverlaysOnEnter => false`；L97 `AllowGlobalTrackControl => null`；L90 `BackgroundParallaxAmount => 1` | 需改造 | C |
| 返回按钮 | 同上 | `FooterContent` | L163 `new Bindable<ScreenFooterContent>(ScreenFooterContent.Legacy(showBackButton: AllowUserExit))` —— 返回按钮由 `AllowUserExit` 控制 | 可移植（概念） | C |
| **`AllowBackButton` 不存在** | 同仓库全量 grep | — | 当前 master 的 `OsuScreen.cs` **无** `AllowBackButton` 成员；旧文档的该结论已过时 | — | C |
| 进场 | `OsuScreen.cs` | `OnEntering` | L217-236：`applyArrivingDefaults(false)` → 应用 mod 音轨设置 → `backgroundStack.Push(ownedBackground = CreateBackground())`（未真正入栈则 Dispose）→ `background = backgroundStack?.CurrentScreen as BackgroundScreen` → `base.OnEntering` | 需改造 | C |
| 离场 | `OsuScreen.cs` | `OnExiting` | L238-258：仅当 `e.Next == e.Destination`（退出序列最后一屏）才播 `sampleExit`，避免批量退出时音效堆叠；`base.OnExiting(e)` 返回 true 可**阻止退出**；自有背景仅在栈顶时 `backgroundStack.Exit()` | 可移植 | C |
| 挂起/恢复 | `OsuScreen.cs` | `OnSuspending` / `OnResuming` | L207-215 保存 `ApplyModTrackAdjustments` 与 `AllowTrackControl` 快照；L195-204 恢复快照后才 `base.OnResuming`；背景不销毁 | 可移植 | C |
| 背景栈 | `OsuScreen.cs` | `ApplyToBackground` | L182-188 无背景栈/背景时会抛 `InvalidOperationException`（显式失败，不静默） | 可移植 | C |
| 场景栈转场 | framework / `osu.Framework/Screens/ScreenStack.cs` | `Push` / `Exit` / `suspend` | L78 `Push`、L86 `Exit`；L117 `newScreenDrawable.OnLoadComplete += _ => newScreen.OnEntering(new ScreenTransitionEvent(source, newScreen))`；L179-180 `from.OnSuspending(...)` 后 `sourceDrawable.Expire()`；**ScreenStack 本身不定义任何淡入淡出** | 可移植（分层思想） | C |
| 转场归属 | `OsuScreen.cs` + `SongSelect.cs` | — | 转场动画由具体 Screen 自己写：SongSelect L679 `this.FadeIn()`、L707/L715 `FadeOut(300, OutQuint)`；框架只负责加载完成/挂起/过期 | 可移植 | C |
| 主菜单 | osu / `osu.Game/Screens/Menu/MainMenu.cs` | `MainMenu` | L56 `HideOverlaysOnEnter => Buttons == null \|\| Buttons.State == ButtonSystemState.Initial`（只在初始态隐藏覆盖层）；L62 `AllowGlobalTrackControl => true` | 需改造 | C |
| 结算屏生命周期 | osu / `osu.Game/Screens/Ranking/ResultsScreen.cs` | `OnEntering` / `OnExiting` | L393-406 进场：背景 `FadeColour(Gray(0.5f), 250)` + 播 `UI/overlay-pop-in`；L408-419 离场：`FadeOut(100)`，若统计面板可见则 `Hide()`，`base.OnExiting` 可阻止 | 可移植 | C |

---

## 2. Song Select

| 主题 | 仓库/路径 | 类/方法 | 观察到的事实 | 可移植性 | 证据 |
|---|---|---|---|---|---|
| 入口屏 | osu / `osu.Game/Screens/Select/SongSelect.cs` | `SongSelect` | L62 `abstract partial class SongSelect : ScreenWithBeatmapBackground, IKeyBindingHandler<GlobalAction>, ISongSelect, IHandlePresentBeatmap, IProvideCursor` | 需改造 | C |
| 关键常量 | `SongSelect.cs` | `const` | L70 `SELECTION_DEBOUNCE=150`；L77 `DIFFICULTY_CALCULATION_DEBOUNCE=150`；L80 `fade_duration=300`；L83 `CORNER_RADIUS_HIDE_OFFSET=20f`；L84 `ENTER_DURATION=600`；L883 `filter_delay=250`；L884 `REVEAL_BACKGROUND_DELAY=200` | 可移植（数值参考） | C |
| 进场/离场 | `SongSelect.cs` | 生命周期 | L675-681 `OnEntering`：`FadeIn()` + `onArrivingAtScreen()`；L683-701 `OnResuming`：`FadeIn(300, OutQuint)`、`ensureGlobalBeatmapValid()`、`detailsArea.Refresh()`、重置音轨并播放；L703-711 `OnSuspending`：`carousel.VisuallyFocusSelected = true` 再淡出 | 可移植 | C |
| 键盘 | `SongSelect.cs` | `OnKeyDown` | L1075-1093 仅处理 `Key.Delete`（且需 Shift）删除谱面，其余交给 `base`；方向键选择由 `Carousel` 基类承担（基类本次未获取，见 §10） | 需改造 | C |
| 右键菜单 | `SongSelect.cs` | `OsuContextMenuContainer` | L193 `Child = new OsuContextMenuContainer` 包住整屏 → 右键菜单由容器统一接管（容器源文件本次 404，见 §10） | 需改造 | C |
| 轮播结构 | osu / `osu.Game/Screens/Select/BeatmapCarousel.cs` | `BeatmapCarousel` | L39 `class BeatmapCarousel : Carousel<BeatmapInfo>`；L53 `SPACING=3f`；L64 `MatchedBeatmapsCount => Filters.Last().BeatmapItemsCount` | 需改造 | C |
| 筛选管线 | `BeatmapCarousel.cs` | `Filters` | L105-107 依次装配 `BeatmapCarouselFilterMatching` → `BeatmapCarouselFilterSorting` → `BeatmapCarouselFilterGrouping`，全部读取同一 `Criteria`；L788 `Filter(FilterCriteria, showLoadingImmediately)`；L784 `Criteria` | 可移植（管线模式） | C |
| 分组 | `BeatmapCarousel.cs` | `GroupDefinition` | L1182-1203 `record GroupDefinition(int Order, LocalisableString Title)`，`Equals` 按去大小写标题比较 | 可移植 | C |
| 选中态 | `BeatmapCarousel.cs` | 选择模型 | L324 `CurrentGroupedBeatmap`、L338 `CurrentBeatmap`、L764 `VisuallyFocusSelected`（挂起时置 true 保证返回可见）；L476-479 `FindCarouselItemsForSelection` 维护 **keyboardSelection 与 selection 双选择**；L696 注释：键盘选择被过滤掉时返回 null | 可移植 | C |
| 随机选图 | `BeatmapCarousel.cs` | `NextRandom` / `PreviousRandom` | L984 / L1122 各返回 bool | 可移植 | C |
| 面板（谱面集） | osu / `osu.Game/Screens/Select/PanelBeatmapSet.cs` | `PanelBeatmapSet` | L39 `HEIGHT = CarouselItem.DEFAULT_HEIGHT * 1.6f`；L181-187 折叠箭头 `FadeIn(DURATION/2, OutQuint)` / `FadeOut(DURATION, OutQuint)` | 可移植 | C |
| 背景延迟加载 | `PanelBeatmapSet.cs` | `scheduledBackgroundRetrieval` | L202 `Scheduler.AddDelayed(..., 50)`：**50ms 后才取工作谱面背景**，L215-217 离场 `Cancel()` 并置空 → 滚动时不逐项加载 | 可移植（性能要点） | C |
| 面板通用层 | osu / `osu.Game/Screens/Select/Panel.cs` | `Panel` | L38/L53 `Background` 写入 `backgroundContainer`；L260-272 `Selected`/`KeyboardSelected` 变更统一走 `updateSelectedState()`；L326 `selectionLayer.Colour = GradientHorizontal(accent 0 → 0.5)`（选中辉光为横向渐变） | 可移植 | C |
| 顶部楔形标题 | osu / `osu.Game/Screens/Select/BeatmapTitleWedge.cs` | `BeatmapTitleWedge` | L33 `: VisibilityContainer`；L35 `corner_radius=10`；L56-59 `OsuHoverContainer` 包裹 `MarqueeContainer`（标题/曲师超长跑马灯）；L210/L216 `FadeIn/FadeOut(SongSelect.ENTER_DURATION / 3, Easing.In)` | 可移植 | C |
| 元数据楔形 | osu / `osu.Game/Screens/Select/BeatmapMetadataWedge.cs` | `BeatmapMetadataWedge` | L83 `InternalChild = new FillFlowContainer{ Direction = Vertical }`；L260 `transition_duration = 300` | 可移植 | C |
| 筛选控件 | osu / `osu.Game/Screens/Select/FilterControl.cs` | `FilterControl` | L39 `HEIGHT_FROM_SCREEN_TOP = 141 - corner_radius`；L41 `corner_radius=10`；L43 `ScopedBeatmapSet`；L45/L130 `SongSelectSearchTextBox`；L46/L159 `ShearedToggleButton`（显示转谱）；L50 `configCollectionFilter`（收藏筛选持久化到配置） | 可移植 | C |
| 旧版排行榜 | 见 §9 | — | 旧文档 `Leaderboard.cs` 在当前 master 已不存在，实际为 `BeatmapLeaderboardWedge.cs`（本次已抓取但未逐行取证） | — | D |

---

## 3. 组件与布局

| 主题 | 仓库/路径 | 类/方法 | 观察到的事实 | 可移植性 | 证据 |
|---|---|---|---|---|---|
| 内部子层 | framework / `osu.Framework/Graphics/Containers/CompositeDrawable.cs` | `InternalChildren` | L55-56 `internalChildren` / `aliveInternalChildren` 均为 **按 `childComparer` 排序的 `SortedList<Drawable>`**；L429 `InternalChildren`，L451 `AliveInternalChildren`，L454 索引即深度 | 需改造 | C |
| 单子约束 | `CompositeDrawable.cs` | `InternalChild` | L353-366 仅当恰有 1 个内部子项时可用，否则抛带计数的异常（显式报错） | 可移植 | C |
| 内容层 | `osu.Framework/Graphics/Containers/Container.cs` | `Content` | L71 `protected virtual Container<T> Content => this;`；L249 `Add` 时 `Content == this && !(drawable is T)` 抛异常（泛型约束在运行时兜底） | 可移植 | C |
| 滚动核心 | `osu.Framework/Graphics/Containers/ScrollContainer.cs` | `ScrollContainer` | L90 `ClampExtension=500`；L95 `distance_decay_clamping=0.012`；L100 `DistanceDecayDrag=0.0035`；L105 `DistanceDecayScroll=0.01`；L110 `DistanceDecayJump=0.01`；L121 `Current`、L129 `Target`；L134 `ScrollableExtent`；L157/L163 `IsScrolledToStart/End`；L378 `velocity_cutoff=0.1` | 可移植（数值直接可用） | C |
| 滚动语义 | `ScrollContainer.cs` | `OnUserScroll` | L465 `OnUserScroll(value, animated = true, distanceDecay = null)`；L478 `Target = Clamp(value, ClampExtension)` → 目标位置允许越界 500 再做回弹 | 可移植 | C |
| Osu 滚动条 | osu / `osu.Game/Graphics/Containers/OsuScrollContainer.cs` | `OsuScrollContainer` | L32-33 `SCROLL_BAR_WIDTH=10`、`SCROLL_BAR_PADDING=3`；L77 `CreateScrollbar` 返回内部 `OsuScrollbar`（L79 起）；L72 拖动滚动条时用 `DistanceDecayOnAbsoluteScroll` 走 `ScrollTo` | 可移植 | C |
| 先子后父布局 | `CompositeDrawable.cs` | `UpdateSubTree` | 本次仅确认内部子层结构与排序，**未**取证 `UpdateSubTree` 的“子先父后”顺序 → 沿用旧文档结论，标记待复核 | — | E |
| 用户界面层 | `osu.Framework/Graphics/UserInterface/*` | — | 目录已列清单（TabControl/TabItem 等），本次未逐文件取证 | — | E |

---

## 4. 动画

| 主题 | 仓库/路径 | 类/方法 | 观察到的事实 | 可移植性 | 证据 |
|---|---|---|---|---|---|
| 变换分组 | framework / `osu.Framework/Graphics/Transforms/Transform.cs` | `TargetMember` / `TargetGrouping` | L44 `abstract string TargetMember`；L56 `virtual string TargetGrouping => TargetMember` → 默认“每个成员各自成组”，可覆写让多个属性共享一组 | 可移植（核心思路） | C |
| 起始时间 | `osu.Framework/Graphics/Transforms/Transformable.cs` | `TransformStartTime` | L35 `Clock?.CurrentTime ?? 0 + TransformDelay`；L40 `TransformDelay` | 可移植 | C |
| 分组跟踪 | `Transformable.cs` | `getTrackerForGrouping` | L103-136 每 `TargetGrouping` 对应一个 `TargetGroupingTransformTracker`，首次使用时创建；L142-158 逐 tracker 更新；L168 移除变换 | 需改造 | C |
| 同组替换 | `Transformable.cs` + Tracker | — | 同组后加入的变换会替换先前未完成变换（osu 既定行为）——本次未读 Tracker 源码，标推断 | — | D |
| 缓动枚举 | framework / `osu.Framework/Graphics/Easing.cs` | `enum Easing` | 该路径下**只有枚举**（None/Out/In/InQuad…InBack/OutBack…），非 `Graphics/Animation/Easing.cs`；旧文档路径需修正 | 可移植 | C |
| 缓动实现 | `osu.Framework/Graphics/Transforms/DefaultEasingFunction.cs` | 公式 | L57 `OutQuad: --time*time*-2+1`；L63 `OutCubic`；L68 `OutQuart`；L85 **`OutQuint = --time^5 + 1`**；L90 `OutExpo = --time^5*16 + 1`；L149 `OutBack`（`back_const`）；L126 `OutElastic`；L183 `OutPow10` | 可移植（公式可直接抄） | C |
| 按钮反馈 | osu / `osu.Game/Graphics/Containers/OsuAnimatedButton.cs`（**注意不在 UserInterface**） | `OsuAnimatedButton` | L26 悬停底色 `White.Opacity(0.1f)`；L103 `hover.FadeIn(500, OutQuint)`；L109 `FadeOut(500, OutQuint)`；L95 禁用 `FadeColour(DimColour, 200, OutQuint)`；L51 默认 `HoverSampleSet.Button` | 可移植 | C |
| 波形容器 | osu / `osu.Game/Graphics/Containers/WaveContainer.cs` | `WaveContainer` | L19-21 `APPEAR_DURATION=800`、`DISAPPEAR_DURATION=500`、`SHADOW_OPACITY=0.2f`；L23-24 `easing_show=OutSine`、`easing_hide=InSine`；L128 内容 `MoveToY(0,800,OutQuint)`；L184/188 PopIn/PopOut（未加载时时长 0，**跳过动画**） | 可移植 | C |
| 可点击容器 | `osu.Game/Graphics/Containers/OsuClickableContainer.cs` | `OsuClickableContainer` | L29 `Content` 独立内层；L31 自动挂 `HoverClickSounds` 并绑定 `Enabled`；L43 点击即播音效 | 可移植 | C |
| 结算卡片动画 | osu / `osu.Game/Screens/Ranking/ScorePanel.cs` | 常量 | L31/36 `CONTRACTED_WIDTH=130`/`HEIGHT=385`；L41 `EXPANDED_WIDTH=360`；L46 `expanded_height=586`；L51 `EXPANDED_TOP_LAYER_HEIGHT=53`；L56 `contracted_top_layer_height=30`；L61 `RESIZE_DURATION=200`；L66 `TOP_LAYER_EXPAND_DELAY=100`；L71 `top_layer_expand_duration=200`；L76 `content_fade_duration=50` | 可移植 | C |
| 结算卡展开时序 | `ScorePanel.cs` | `updateExpandedState` | L277 `ResizeTo(Size, 200, OutQuint)`；L282 `BeginDelayedSequence(topLayerExpanded ? 0 : RESIZE_DURATION + TOP_LAYER_EXPAND_DELAY)`；L289-295 上下层 `MoveToY(±EXPANDED_TOP_LAYER_HEIGHT/2, 200, OutQuint)`；L299-300 内容 `FadeIn(50)` | 可移植 | C |

---

## 5. 输入与焦点

| 主题 | 仓库/路径 | 类/方法 | 观察到的事实 | 可移植性 | 证据 |
|---|---|---|---|---|---|
| 双击阈值 | framework / `osu.Framework/Input/MouseButtonEventManager.cs` | `DoubleClickTime` | L53 `public virtual float DoubleClickTime => 250;` | 可移植 | C |
| 拖拽阈值 | `MouseButtonEventManager.cs` | `ClickDragDistance` | L58 `=> 10;`；L92 指针位移 `> ClickDragDistance` 才判定拖拽开始 | 可移植 | C |
| 双击判定 | `MouseButtonEventManager.cs` | `HandleButtonStateChange` | L110 `LastClickTime != null && Time.Current - LastClickTime < DoubleClickTime`；L115 `BlockNextClick = true` 抑制本次 click；L132-139 `BlockNextClick` 复位 → **双击不会触发两次单击** | 可移植 | C |
| 拖拽期间不误触 | `MouseButtonEventManager.cs` | `DraggedDrawable` | L83/L214-216 拖拽对象记录；L130 `EnableClick && DraggedDrawable?.DragBlocksClick != true` 才派发 Click；L231-235 失效时解绑 | 可移植 | C |
| 焦点持有 | `osu.Framework/Input/InputManager.cs` | `FocusedDrawable` | L51 `FocusedDrawable`；L57 `FocusedDrawableThisClick`（区分“本次点击生效”的焦点）；L407-434 `ChangeFocus`：先清空再设置，并写 Debug 日志；L425 在 `OnFocusLost` 内改焦点会抛异常 | 需改造 | C |
| 队列优先级 | `InputManager.cs` | `buildNonPositionalInputQueue` | L601-619 先收集子级队列，再 `inputQueue.Remove(FocusedDrawable); inputQueue.Add(FocusedDrawable)` → 焦点元素**最后**入队；L625 `inputQueue.Reverse()`，L647 `positionalInputQueue.Reverse()` → 命中测试/事件按绘制层从前往后。焦点元素最终处于最高优先级 | 需改造 | C |
| 按键管理器基类 | `osu.Framework/Input/ButtonEventManager.cs` | `ButtonEventManager<TButton>` | L18 抽象泛型类、L25 `readonly TButton Button`、L53 `HandleButtonStateChange`；双击/拖拽阈值只在鼠标子类中定义 | 需改造 | C |
| Drawable 输入钩子 | `osu.Framework/Graphics/Drawable.cs` | `OnHover/OnMouseDown/OnClick/OnKeyDown` | L2145 `OnHover => Handle(e)`；L2161 `OnMouseDown => Handle(e)`；L2182 `OnClick => Handle(e)`；L2253 `OnKeyDown => Handle(e)`；L2400 `HasFocus`；L2461 `DragBlocksClick => true`（默认拖拽阻止点击） | 需改造 | C |

---

## 6. 结算

| 主题 | 仓库/路径 | 类/方法 | 观察到的事实 | 可移植性 | 证据 |
|---|---|---|---|---|---|
| 准确率圆环时序 | osu / `osu.Game/Screens/Ranking/Expanded/Accuracy/AccuracyCircle.cs` | 常量 | L39 `APPEAR_DURATION=200`；L44 `ACCURACY_TRANSFORM_DELAY=450`；L49 `ACCURACY_TRANSFORM_DURATION=3000`；L34 `TOTAL_DURATION = 200+450+3000 = 3650`；L54 `TEXT_APPEAR_DELAY = 3000/2 = 1500`（评级文字在圆环填到一半时出现） | 可移植（TAPIN 评级动效核心参考） | C |
| 评级圆点 | `AccuracyCircle.cs` | 常量 | L59 `RANK_CIRCLE_TRANSFORM_DELAY=150`；L64 `RANK_CIRCLE_TRANSFORM_DURATION=800`；L69 `RANK_CIRCLE_RADIUS=0.05f`；L74 `accuracy_circle_radius=0.2f`；L79 `VIRTUAL_SS_PERCENTAGE=0.01`；L84 `GRADE_SPACING_PERCENTAGE=2.0/360` | 可移植 | C |
| 结算屏编排 | `osu.Game/Screens/Ranking/ResultsScreen.cs` | 常量/字段 | L41 `BACKGROUND_BLUR=10`；L103 `popInSample = @"UI/overlay-pop-in"`；L124 `StatisticsPanel`；L134 `PostExpandAction = () => StatisticsPanel.ToggleVisibility()`；L189 `OverlayActivationMode` 延迟 `AccuracyCircle.TOTAL_DURATION + 1000`（**3650+1000=4650ms**）后恢复 `All` | 可移植 | C |
| 统计面板 | osu / `osu.Game/Screens/Ranking/Statistics/StatisticsPanel.cs` | `StatisticsPanel` | L35 `SIDE_PADDING=20`；L201 子项 `FadeIn(250, OutQuint)`；L315 `this.FadeIn(350, OutQuint)`；L323 `FadeOut(250, OutQuint)`；L41 注释：传入非空 Score 时展示 `OverallRanking`（该文件本次 404，见 §10） | 可移植 | C |
| 评级枚举 | osu / `osu.Game/Scoring/ScoreRank.cs` | `enum ScoreRank` | L14-36 仅 `D/C/B/A/S/SH/X/XH`，**没有 SS/SSS/SSS+**；评级视觉与 TAPIN 的舞萌式 `S/S+/SS/SSS/SSS+` **冲突**，只能借鉴其“圆环填充 + 评级文字延迟出现”的编排 | 需改造 | C |
| 结算鼓掌音 | `ResultsScreen.cs` | `PlayApplause(ScoreRank)` | L259-289 按评级切换 legacy 掌声样本；L270 评级 `>= B` 才使用 legacy 掌声 → 评级不只是视觉，还驱动音频资源选择 | 需改造 | C |
| 奖章揭晓 | osu / `osu.Game/Overlays/MedalAnimation.cs` | `MedalAnimation` | L29 `DISC_SIZE=400`；L31 `border_width=5`；L191 `initial_duration=400`；L192 `step_duration=900`；L205-217 圆盘 `FadeIn(400)` + `ScaleTo(1, 800, OutElastic)`，粒子同帧淡入，`initial+200` 后左右缎带 `ResizeWidthTo(1, 900, OutQuint)`；L225-229 每 `step_duration` 调度下一步；L240/245 淡入淡出 200ms；L309 最终 `FadeOut(500)` | 可移植（奖章揭晓节奏） | C |
| 结算展开/收起过渡 | `ResultsScreen.cs` | 展开逻辑 | L453-463 展开：`MoveToX(orig)` → `MoveToX(SIDE_PADDING, 400, OutElasticQuarter)`，contracted `FadeOut(150, OutQuint)`，背景 `Gray(0.4)` 400ms；L477-487 收起：`MoveToX(0, 250, OutElasticQuarter)`，contracted `FadeIn(150, OutQuint)`，背景 `Gray(0.5)` 250ms | 可移植 | C |

---

## 7. 覆盖层与通知

| 主题 | 仓库/路径 | 类/方法 | 观察到的事实 | 可移植性 | 证据 |
|---|---|---|---|---|---|
| 覆盖层基类 | framework / `osu.Framework/Graphics/Containers/OverlayContainer.cs` | `OverlayContainer` | L13 `abstract partial class OverlayContainer : VisibilityContainer`；L44 `DragBlocksClick => false`（覆盖层不吞拖动点击） | 可移植 | C |
| 可见性状态机 | `osu.Framework/Graphics/Containers/VisibilityContainer.cs` | `State` | L16 `Bindable<Visibility> State`；L50 `Show()`、L55 `Hide()`、L60 `ToggleVisibility()`；L62-63 隐藏时**同时关闭定位与非定位输入传播**；L68/L74 抽象 `PopIn()/PopOut()`；L25 `StartHidden` | 可移植（状态机） | C |
| 通知容器 | osu / `osu.Game/Overlays/NotificationOverlay.cs` | `NotificationOverlay` | L38 `WIDTH=320`；L40 `TRANSITION_LENGTH=600`；L186/L256 PopIn/PopOut 音效走**去抖**（注释 L254 承认共用一个去抖会导致偶发不播） | 可移植 | C |
| 通知本体 | osu / `osu.Game/Overlays/Notifications/Notification.cs` | `Notification` | L50 `Transient`（仅 toast，不进历史）；L64 `PopInSampleName = "UI/notification-default"`；L65 `PopOutSampleName = "UI/overlay-pop-out"`；L67 `CORNER_RADIUS=6`；L261 `FadeInFromZero(200)`；L266 `initialFlash.FadeOutFromOne(2000, OutQuart)`；L280 `FadeOut(600, Easing.In)`、L282 `FadeOut(100)`；L442 背景 `FadeIn(200, OutQuint)` | 可移植 | C |
| 通知分组 | `osu.Game/Overlays/Notifications/NotificationSection.cs` | `NotificationSection` | L21 `: AlwaysUpdateFillFlowContainer<Drawable>`；L48 构造接受 `acceptedNotificationTypes`（null = 全收）；L72-100 头部含 `ClearAllButton` 与计数文本；L110 通知流 `Spacing = (5, 0)` | 可移植 | C |
| 奖章覆盖层 | `osu.Game/Overlays/MedalOverlay.cs` | `MedalOverlay` | 已抓取但未逐行取证（与 §6 MedalAnimation 配套） | 可移植 | D |

---

## 8. 音效

| 主题 | 仓库/路径 | 类/方法 | 观察到的事实 | 可移植性 | 证据 |
|---|---|---|---|---|---|
| 悬停去抖 | osu / `osu.Game/Graphics/UserInterface/HoverSampleDebounceComponent.cs` | `OnHover` | 通过 `SessionStatics.GetBindable<double?>(Static.LastHoverSoundPlaybackTime)` 做**全局**去抖；`Time.Current - lastPlaybackTime >= OsuGameBase.SAMPLE_DEBOUNCE_TIME` 才播；`e.HasAnyButtonPressed` 时直接返回 false（**滚动/拖拽中不响**） | 可移植 | C |
| 去抖常量 | `osu.Game/OsuGameBase.cs`（未抓取） | `SAMPLE_DEBOUNCE_TIME` | 旧文档记录 20ms，本次**未抓取验证** → 引用时须复核 | — | E |
| hover 音 | `osu.Game/Graphics/UserInterface/HoverSounds.cs` | `HoverSounds` | 资源 `UI/{SampleSet}-hover`，缺失时回退默认组；`PlayWithRandomPitch(sampleHover, pitchVariation: 0.02)`；`Enabled` 可整体关闭 | 可移植 | C |
| click/select 音 | `osu.Game/Graphics/UserInterface/HoverClickSounds.cs` | `HoverClickSounds` | 资源 `UI/{SampleSet}-select`、禁用态 `-select-disabled`；`pitchVariation: 0.01`；仅 `buttons.Contains(e.Button)` 时播（默认左键） | 可移植 | C |
| 点击入口 | `osu.Game/Graphics/Containers/OsuClickableContainer.cs` | `OnClick` | L43 每次点击播一次 select 音，无额外节奏约束 | 可移植 | C |
| 选图错误音 | `SongSelect.cs` | `errorSample` | L181 `@"UI/generic-error"`；L377/L382 播放（无效谱面/操作失败） | 可移植 | C |

---

## 9. 命名漂移：旧研究 → 当前 master

| 旧文档路径/类名 | 当前实际 | 影响 |
|---|---|---|
| `osu.Game/Screens/Select/BeatmapSetPanel.cs` | `osu.Game/Screens/Select/PanelBeatmapSet.cs` | 旧结论中的类名需替换 |
| `osu.Game/Screens/Select/Leaderboard.cs` | `osu.Game/Screens/Select/BeatmapLeaderboardWedge.cs` | 排行榜结构结论需重读 |
| `osu.Game/Screens/Select/BeatmapInfoWedge.cs` | 拆为 `BeatmapTitleWedge.cs` + `BeatmapMetadataWedge.cs` | 楔形布局分两文件 |
| `osu.Game/Overlays/OverlayContainer.cs` | `osu.Framework/Graphics/Containers/OverlayContainer.cs` | 覆盖层属于 framework，不在 game |
| `osu.Game/Graphics/UserInterface/OsuAnimatedButton.cs` | `osu.Game/Graphics/Containers/OsuAnimatedButton.cs` | 目录迁移 |
| `osu.Framework/Graphics/Animation/Easing.cs` | `osu.Framework/Graphics/Easing.cs`（仅枚举）+ `Graphics/Transforms/DefaultEasingFunction.cs`（公式） | 引用公式必须改路径 |
| `OsuScreen.AllowBackButton` | 不存在；`AllowUserExit` + `FooterContent` | 旧文档“返回键可控”结论需改写 |
| `OsuScreen.OnEntering` 空实现 | 现有背景栈 Push/Expire 逻辑（L217-236） | 旧文档低估了进场职责 |

---

## 10. 未能获取 / 存在冲突

| 项 | 状态 | 说明 |
|---|---|---|
| `osu.Game/Graphics/Carousel.cs`（`BeatmapCarousel : Carousel<BeatmapInfo>` 基类） | **404 本次未获取** | 键盘方向键导航、`AbsoluteScrolling`、`ScrollIntoView` 等结论**不要**引用；§2 键盘行为仅记录 `SongSelect.OnKeyDown` 实际内容 |
| `osu.Game/Screens/Select/BeatmapCarouselFilter.cs`（接口） | **404 本次未获取** | 筛选器接口签名未取证 |
| `osu.Game/Graphics/UserInterface/OsuContextMenuContainer.cs` | **404 本次未获取** | 右键菜单容器实际位置未确认；仅确认 SongSelect L193 使用该类名 |
| `osu.Game/Screens/Ranking/Statistics/OverallRanking.cs` | **404 本次未获取** | 可能已改为目录或改名；全局排名展示逻辑未取证 |
| `osu.Game/OsuGameBase.cs`（`SAMPLE_DEBOUNCE_TIME`） | **本次未获取** | 去抖毫秒数待复核；旧文档 20ms 未验证 |
| “长按揭示背景”完整实现 | **部分** | 已证实 `REVEAL_BACKGROUND_DELAY=200`（SongSelect L884）与 `PanelBeatmapSet` 50ms 延迟取图；但长按判定的具体代码未在本次抓取文件中定位 → 结论只能是“存在 200ms 揭示延迟常量” |
| 布局“先子后父”更新顺序 | **本次未取证** | `CompositeDrawable` 只确认内部子层结构；旧文档结论标 E，不得作为实现依据 |
| `osu.Game/Overlays/MedalOverlay.cs`、`BeatmapLeaderboardWedge.cs`、`BeatmapCarouselFilterSorting.cs`、`ContractedPanelMiddleContent.cs` | 已抓取、**未逐行取证** | 可复用文件已在本地；写入设计文档前需再取证 |
| 评级体系冲突 | **明确冲突** | osu `ScoreRank` 只有 D/C/B/A/S/SH/X/XH；TAPIN 的 S+/SS/SSS/SSS+ 不能映射到 osu 枚举，只能借鉴动画编排 |
| GitHub Contents API | 403 限流 | 目录清单来自 HTML tree 解析，可能不含目录内全部文件（隐藏/新文件） |
| Commit SHA | 未记录 | 行号仅在本次快照内自洽；跨时间引用需重新抓取 |
| 旧研究文件本身 | 与本次抓取有差异 | 见 §9；**以本篇为准** |

---

## 11. 对 TAPIN 的移植要点（结论层）

1. **转场责任分层（C）**：`ScreenStack` 只负责加载完成时触发 `OnEntering`、挂起时 `OnSuspending` 后 `Expire`；淡入淡出由各 Screen 自己写（SongSelect 300ms `OutQuint`）。TAPIN 页面容器应同样只做栈管理，动画放到页面层。
2. **返回可控（C）**：用 `OnExiting` 返回值拦截退出，而不是全局禁用返回键；TAPIN 的“未保存/答题中确认”应走这条链路。
3. **背景生命周期（C）**：背景挂在独立背景栈上，屏进则 Push、屏退若为栈顶则 Exit；TAPIN 词库/学习/结算共用的氛围背景应做同样处理，避免每页自建背景。
4. **选中态唯一出口（C）**：面板所有选中变化统一进 `updateSelectedState()`（Panel L260-272），键盘选中与鼠标选中分离两条 Bindable；TAPIN 的单词卡/词书列表应保留“键盘焦点”与“实际选中”两个状态。
5. **筛选管线（C）**：Matching → Sorting → Grouping 三段纯函数式过滤器共享同一 `FilterCriteria`；TAPIN 词库（等级/词性/来源/收藏）应复用该结构，而不是在组件里写 if。
6. **滚动参数可直接借用（C）**：`DistanceDecayDrag=0.0035`、`DistanceDecayScroll=0.01`、`ClampExtension=500`、`SCROLL_BAR_WIDTH=10/PADDING=3` 可原样作为 TAPIN 列表基线。
7. **同组变换替换（C/D）**：`TargetGrouping` 默认等于 `TargetMember`，可覆写以让多属性共享一组；TAPIN 动画层须实现“同组新动画替换旧动画 + 可打断”，否则 Combo 动画会互相争夺。
8. **结算节奏可量化（C）**：准确率圆环 200 出现 + 450 延迟 + 3000 填充（总 3650ms），文字在 1500ms 出现，评级圆点 150ms 后 800ms 填满；TAPIN 的 SSS 结算可照此节奏改造（评级符号需自研）。
9. **输入阈值（C）**：双击 250ms、拖拽 10px、拖拽期间阻止 click、双击阻止二次单击；TAPIN 答题选项必须沿用“拖拽/双击不误触”的判定顺序。
10. **音效节流（C）**：悬停音全局去抖 + 随机音高（hover 0.02 / click 0.01）+ 按键按下时静音，且音频失败不得阻塞交互（资源缺失回退默认组）；TAPIN 的 Combo 音必须独立于答题判定链路。

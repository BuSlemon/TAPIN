# osu!lazer UI 机制逆向研究报告

> 对象：`ppy/osu`（osu!lazer）与 `ppy/osu-framework`，master 分支。性质：只读源码研究。面向：WordFlow（原生 JS + CSS + WAAPI + Web Audio）的可移植性评估。

## 0 摘要

osu!lazer 的 UI 不是组件库，而是建立在自绘图层的**保留式动画系统**：每个 `Drawable` 持有自己的时钟与变换队列，位置、缩放、透明度、颜色乃至自定义字段都经同一条 `Transform` 管线按绝对毫秒求值。核心结论：

1. **动画是"属性即时间函数"**：`Transform` 记录起止时间/起止值/缓动，逐帧求值，与 WAAPI 的 `currentTime → effect` 同构。
2. **时长偏长、缓动偏重**：hover 40ms 起手 + 800ms 尾段，点击闪光 500ms，Tab 500ms，面板 200ms，结算背景 250~400ms，几乎都用 `Easing.OutQuint`。
3. **输入是"逆序队列 + 前向阻断"**：pos/非 pos 队列均 `Reverse()`；`OnClick` 要求 down 与 up 命中同一对象；双击 250ms、拖拽 10px。
4. **页面栈自身不做转场**：`ScreenStack` 只管生命周期与 `Expire()`，时长由各 `OsuScreen` 自写。
5. **Overlay 只有 Hidden/Visible 两态**，波浪进场常量 800/500ms。
6. **音效关键在节流**：默认并发 2、hover 全局去抖 20ms、随机音高 ±2%/±1%。

## 1 研究方法与源码版本

| 项 | 值 |
|---|---|
| 仓库 | `ppy/osu`、`ppy/osu-framework` |
| 分支 | `master` |
| 抓取方式 | `raw.githubusercontent.com/<repo>/master/<path>` 单文件下载；目录用 GitHub HTML 解析 `"path":"..."` |
| 抓取时间 | 2026-11-19 19:38 ~ 19:47（Asia/Shanghai） |
| 本地缓存 | `%TEMP%\wf-osu-research\`（只读，不进入项目） |
| 快照性质 | master 滚动快照，非 release tag；行号仅对该次抓取有效 |

限制：`git clone` 在本机网络失败、`api.github.com` 限流，故未做全仓库检索；"未找到"仅指在已下载文件与目录列表范围内未找到。所有时长/缓动/数值均取自源码字面量，无法确认者列入第 6 节。引用约定：`osu.Framework/...` 属 `ppy/osu-framework`，`osu.Game/...` 属 `ppy/osu`。

## 2 模块逐项分析

### 2.1 组件绘制体系（Drawable / CompositeDrawable / Container）

路径：`osu.Framework/Graphics/Drawable.cs`、`osu.Framework/Graphics/Containers/{CompositeDrawable,Container}.cs`。

`Drawable.LoadState` 表达加载阶段（`Drawable.cs#L195-L202`）：`NotLoaded → Ready → Loaded`，`IsLoaded` 即 `LoadState >= Ready`。`CompositeDrawable.LoadComponent`（`CompositeDrawable.cs#L125-L126`）允许子项在入树前预加载以继承依赖与时钟。`Container<T>.Add` 永远加到 `Content`，内部结构用 `AddInternal`，子类可重定向内容层（`Container.cs#L217-L229`）：

```csharp
if (Content == this)
    AddInternal(drawable);
else
    Content.Add(drawable);
```

每帧顺序固定为"子项后置生命周期 → 子项更新 → 后置调度 → `UpdateAfterChildren` → 尺寸计算"（`CompositeDrawable.cs#L921-L951`）：

```csharp
UpdateAfterChildrenLife();

for (int i = 0; i < aliveInternalChildren.Count; ++i)
    updateChild(aliveInternalChildren[i]);

if (schedulerAfterChildren != null)
    schedulerAfterChildren.Update();

UpdateAfterChildren();
updateChildrenSizeDependencies();
UpdateAfterAutoSize();
```

这就是 osu 的"先子后父"布局原则（`OsuTabControl` 的下划线宽度插值依赖它）。**可移植**：内容层/内部层用 `.content` 插槽 + 装饰节点表达；先子后父对应 `getBoundingClientRect()`。**不可移植**：多阶段异步加载与依赖注入。

### 2.2 变换动画（Transform / TransformSequence / Easing）

路径：`osu.Framework/Graphics/Transforms/{Transformable,Transform,TransformSequence,TransformableExtensions,DefaultEasingFunction}.cs`、`osu.Framework/Graphics/Easing.cs`。

`Transformable` 不保存进度，只保存时间原点（`Transformable.cs#L35-L40`）；新建变换时由扩展方法钉住起点（`TransformableExtensions.cs#L158-L163`）：

```csharp
public double TransformStartTime => (Clock?.CurrentTime ?? 0) + TransformDelay;
protected double TransformDelay { get; private set; }
...
double startTime = t.TransformStartTime;
transform.StartTime = startTime;
transform.EndTime = startTime + duration;
transform.EndValue = newValue;
transform.Easing = easing;
```

`AddTransform` 是唯一入口（`Transformable.cs#L381-L416`）：未上时钟的对象**立即落到终值**，已过期/已开始的变换立刻求值，避免构造期丢动画与入队跳变：

```csharp
if (Clock == null)
{
    transform.ReadIntoStartValue();
    transform.Apply(transform.EndTime);
    transform.TriggerComplete();
    return;
}

getTrackerForGrouping(transform.TargetGrouping, true).AddTransform(transform, customTransformID);

if (transform.StartTime < Time.Current || transform.EndTime <= Time.Current)
    updateTransforms(Time.Current, !RemoveCompletedTransforms && transform.StartTime <= Time.Current);
```

每条变换有 `TargetGrouping`（`Transform.cs#L56`），同组新变换中止旧变换、异组并行；`BeginAbsoluteSequence` 临时改 `TransformDelay` 批量改写起点（L323-L341），是 `Delay()`/`Then()` 的底层。序列（`TransformSequence.cs`）：`Append` 合并子序列（L128-L148）；`Loop` 把同一批 `Transform` 起止时间不断后移再注册，`LoopCount=-1` 无限（L293-L348）；`Then` L357-L360；`Delay` L385-L390；`OnComplete` L400。

缓动可精确复刻（`DefaultEasingFunction.cs#L39-L185`）：

```csharp
case Easing.Out:
case Easing.OutQuad:  return time * (2 - time);
case Easing.OutQuint: return --time * time * time * time * time + 1;
case Easing.OutBack:  return --time * time * ((back_const + 1) * time + back_const) + 1;
case Easing.OutPow10: return --time * Math.Pow(time, 10) + 1;
```

`OutElastic`（L126-L127）：`Math.Pow(2, -10 * time) * Math.Sin((time - elastic_const2) * elastic_const) + 1 - elastic_offset_full * time`。`OutQuint` 与 CSS `cubic-bezier(0.23,1,0.32,1)` 接近但不等价，要求一致时逐帧求值。

**可移植**：`{start, end, from, to, easing, apply}` 用 JS 闭包 + rAF 求值；`Then/Delay/Loop` 只是对 `nextStartTime` 的算术；缓动可 1:1 翻译。**不可移植**：C# 属性 setter 被变换系统接管，Web 端须显式读写 CSS 变量。**不建议移植**：`BeginAbsoluteSequence` 默认递归整棵子树的语义。

### 2.3 输入系统（命中、点击、双击、拖拽、焦点）

路径：`osu.Framework/Input/{InputManager,MouseButtonEventManager}.cs`、`osu.Framework/Graphics/Drawable.cs`。

位置队列每帧重建后整体反转；非位置队列同样反转，但先把焦点对象移到队尾，保证键盘事件先到焦点（`InputManager.cs#L601-L649`）：

```csharp
if (!unfocusIfNoLongerValid())
{
    inputQueue.Remove(FocusedDrawable);
    inputQueue.Add(FocusedDrawable);
}

inputQueue.Reverse();
```

单对象的入队条件是"允许传播 + 处理位置输入 + 命中"，默认命中即矩形（`Drawable.cs#L2435-L2495`）：

```csharp
internal virtual bool BuildPositionalInputQueue(Vector2 screenSpacePos, List<Drawable> queue)
{
    if (!PropagatePositionalInputSubTree)
        return false;

    if (HandlePositionalInput && ReceivePositionalInputAt(screenSpacePos))
        queue.Add(this);

    return true;
}
```

子类可覆盖 `ReceivePositionalInputAt` 实现圆形、裁剪或"接受父级范围"（`HoverSampleDebounceComponent` 即如此）。悬停按队列顺序派发 `OnHover`，返回 `true` 会阻断后面更深的对象，但不会阻止它们被标记 `IsHovered`；帧末对离开者补发 `HoverLost`，保证成对（`InputManager.cs#L657-L707`）。

阈值（`MouseButtonEventManager.cs#L53-L58`）：

```csharp
public virtual float DoubleClickTime => 250;
public virtual float ClickDragDistance => 10;
```

按下先派发 `MouseDownEvent` 再判双击（L101-L121）；抬起才派发 `ClickEvent`，门槛是"未拖拽 + 未被双击阻断 + 目标仍命中"（L123-L174）：

```csharp
if (EnableClick && DraggedDrawable?.DragBlocksClick != true)
{
    if (!BlockNextClick)
    {
        LastClickTime = InputManager.Time.Current;
        handleClick(state, targets);
    }
}

BlockNextClick = false;
...
var drawables = targets.Intersect(InputQueue)
                       .Where(t => t.IsAlive && t.IsPresent && t.ReceivePositionalInputAt(state.Mouse.Position));
```

按下后移动超过 10px 启动拖拽（L85-L99）。焦点开关为 `RequestsFocus` / `AcceptsFocus` / `ChangeFocusOnClick`（`Drawable.cs#L2406-L2416`），点击改焦仅在本次点击未显式改焦时发生（`MouseButtonEventManager.cs#L163-L168`）。

**可移植**：`document.elementsFromPoint()` 直接给出逆序队列；`pointerdown/pointerup` 成对记录命中；250ms/10px 原样保留；hover 需手动维护集合以抵消 DOM 的 enter/leave 抖动。**不可移植**：`PassThroughInputManager` 的树级阻断，用 `stopPropagation()` + 穿透标记近似。**注意**：DOM `click` 在拖拽后仍可能补发，不等价于 osu 语义。

### 2.4 页面栈与转场（Screen / ScreenStack / OsuScreen）

路径：`osu.Framework/Screens/{Screen,ScreenStack}.cs`、`osu.Game/Screens/{OsuScreen,OsuScreenStack}.cs`。

`Screen` 只有四个空钩子（`Screen.cs#L35-L41`）；`OnExiting` 返回 `true` 即阻止退出，且 `RemoveWhenNotAlive => false`（L18），屏幕不会因不可见被回收：

```csharp
public virtual void OnEntering(ScreenTransitionEvent e) { }
public virtual bool OnExiting(ScreenExitEvent e) => false;
public virtual void OnResuming(ScreenTransitionEvent e) { }
public virtual void OnSuspending(ScreenTransitionEvent e) { }
```

压栈时把 `OnEntering` 挂在 `OnLoadComplete` 上（`ScreenStack.cs#L91-L132`），`finishPush` 挂载子项并挂起父屏（L139-L155）。挂起通过 `Expire()` 把源屏 `LifetimeEnd` 钉在当前时刻，从此不再更新（L162-L182）。退栈先询问 `OnExiting`，确认后清 `ValidForResume/ValidForPush`，首个退出者 `Expire()`（L284-L333）：

```csharp
bool blockRequested = toExit.OnExiting(new ScreenExitEvent(toExit, next, destination ?? next));

if ((source == null || toExit.ValidForResume) && blockRequested)
    return true;
...
toExit.ValidForResume = false;
toExit.ValidForPush = false;
```

恢复只做回调与重置生命周期（L359-L373）：`CurrentScreen.OnResuming(...)`，随后 `CurrentScreen.AsDrawable().LifetimeEnd = double.MaxValue`。

**栈本身没有任何时长常量**：`ScreenStack` 全文无 `duration/Fade/MoveTo`；`OsuScreenStack` 只做背景栈、事件与视差（`OsuScreenStack.cs#L66-L67`）。转场由各屏自写，`OsuScreen` 提供的可复用点：`OnEntering` 把背景压栈（L217-L236）；出场音效只在最终目的地播放 `UI/screen-back`，避免递归返回叠音（L238-L258）；logo 300ms 淡出（L263-L275）：

```csharp
bool arrivingAtFinalDestination = e.Next == e.Destination;

if (ValidForResume && PlayExitSound && arrivingAtFinalDestination)
    sampleExit?.Play();
...
logo.FadeOut(300, Easing.OutQuint);
```

**可移植**：Push/Suspend/Resume/Exit 四态用页面栈数组 + `display:none`；`OnExiting` 返回 `bool` 对应路由守卫；300ms/`OutQuint` 可直接抄。**不可移植**：`Expire()` 依赖 `LifetimeEnd` 与时钟，Web 端用 `AbortController` + 移除 DOM 等效。**重要事实**：不存在"统一转场时长"，必须逐屏读。

### 2.5 Overlay 弹窗（VisibilityContainer / WaveOverlay / FocusedOverlay）

路径：`osu.Framework/Graphics/Containers/{VisibilityContainer,OverlayContainer,FocusedOverlayContainer}.cs`、`osu.Game/Graphics/Containers/{OsuFocusedOverlayContainer,WaveContainer}.cs`、`osu.Game/Overlays/{WaveOverlayContainer,FullscreenOverlay}.cs`。`osu.Game/Overlays/OverlayContainer.cs` **不存在**。

`VisibilityContainer` 只有两态（`VisibilityContainer.cs#L16`、L96-L100），没有 `Showing/Hiding`，也没有内置时长：

```csharp
public readonly Bindable<Visibility> State = new Bindable<Visibility>();

public enum Visibility
{
    Hidden,
    Visible
}
```

过渡由子类 `PopIn()`/`PopOut()` 决定（L68、L74），`UpdateState` 只切状态（L81-L93）；首帧隐藏用"先 `PopOut()` 再 `FinishTransforms(true)`"避免开场动画（L27-L38）。输入传播随状态开关（L62-L63）。

`OverlayContainer` 默认阻断位置输入与滚动、不阻断键盘，且 `DragBlocksClick => false`（`OverlayContainer.cs#L18-L49`）。`OsuFocusedOverlayContainer` 使用 `UI/overlay-pop-in`、`UI/overlay-pop-out`（L22-L23），把整个屏幕纳入命中（L71-L74），实现"外部按下、外部抬起即关闭"（L76-L91），`Back` 直接 `Hide()`（L98-L103），状态变化时播进出音效并通知遮挡层（L115-L150），`PopOut` 停止预览音轨（L152-L155）。

`WaveContainer` 常量（`WaveContainer.cs#L19-L24`）：

```csharp
public const float APPEAR_DURATION = 800;
public const float DISAPPEAR_DURATION = 500;
public const float SHADOW_OPACITY = 0.2f;

private const Easing easing_show = Easing.OutSine;
private const Easing easing_hide = Easing.InSine;
```

内容层 800ms `OutQuint` 上移、4 条波浪各 800ms `OutSine` 滑入；退场内容层 500ms `Easing.In`、波浪 500ms `InSine`（L123-L142、L184-L192）。四条波浪 `FinalPosition` 为 `-930 / -560 / -390 / -220`，旋转 `13 / -7 / 4 / -2` 度（L87-L110）。`WaveOverlayContainer` 叠加淡入淡出（L35-L49）：

```csharp
protected override void PopIn()
{
    Waves.Show();
    this.FadeIn(100, Easing.OutQuint);
}

protected override void PopOut()
{
    Waves.Hide();
    this.FadeOut(WaveContainer.DISAPPEAR_DURATION, Easing.InQuint)
        .OnComplete(_ => base.PopOut());
}
```

`FullscreenOverlay` 再把边缘阴影一起淡化：进场 `FadeEdgeEffectTo(0.2, 800, Out)`，退场 `FadeEdgeEffectTo(0, 500, In)`（`FullscreenOverlay.cs#L115-L125`）。

**可移植**：两态 + `PopIn/PopOut` 用 `open` class + `transitionend`；800/500ms、`OutSine/InSine`、内容层 `OutQuint`、遮罩 0.2 都能照抄；四条波浪用 4 个绝对定位 `div` + 不同 `rotate` 并行播放。**不建议照搬**：`Schedule()` 等待父级的写法。**需额外实现**：焦点陷阱、滚动锁、媒体暂停。

### 2.6 音效（Sample / 随机音高 / 全局去抖）

路径：`osu.Framework/Audio/Sample/{Sample,SampleChannel,SampleBass,SampleBassFactory,SampleChannelBass}.cs`、`osu.Game/Audio/SamplePlaybackHelper.cs`、`osu.Game/Graphics/UserInterface/{HoverSampleDebounceComponent,HoverSounds,HoverClickSounds}.cs`。

`Sample` 默认并发 2，`Play()` 即取通道并播放（`Sample.cs#L13`、L24-L42）。真正生效的限制在 Bass 层（`SampleBassFactory.cs#L83-L85`）：

```csharp
const BassFlags flags = BassFlags.Default | BassFlags.SampleOverrideLongestPlaying;
using (var handle = new ObjectHandle<byte[]>(data, GCHandleType.Pinned))
    SampleId = Bass.SampleLoad(handle.Address, 0, dataLength, PlaybackConcurrency.Value, flags);
```

`SampleOverrideLongestPlaying` 表示超过上限时抢占最早开始者；`updatePlaybackConcurrency` 目前为空实现（L52-L64），注释说明 ManagedBass 不支持运行时改并发。通道创建见 `SampleChannelBass.cs#L201-L222`。

随机音高（`SamplePlaybackHelper.cs#L17-L27`）：

```csharp
public static SampleChannel? PlayWithRandomPitch(Sample? sample, double pitchVariation = 0.2f)
{
    var chan = sample?.GetChannel();
    if (chan == null)
        return null;

    chan.Frequency.Value = RNG.NextDouble(1 - pitchVariation, 1 + pitchVariation);
    chan.Play();

    return chan;
}
```

调用方都收窄范围：hover `0.02`（`HoverSounds.cs#L40-L46`，即 `0.98x~1.02x`）、click `0.01`（`HoverClickSounds.cs#L57-L58`，即 `0.99x~1.01x`）。Click 音按 `Enabled` 切换 `-select` / `-select-disabled`。

全局去抖 `SAMPLE_DEBOUNCE_TIME = 20`（`OsuGameBase.cs#L98-L101`），逻辑（`HoverSampleDebounceComponent.cs#L30-L45`）：

```csharp
protected override bool OnHover(HoverEvent e)
{
    // hover sounds shouldn't be played during scroll operations.
    if (e.HasAnyButtonPressed)
        return false;

    bool enoughTimePassedSinceLastPlayback = !lastPlaybackTime.Value.HasValue || Time.Current - lastPlaybackTime.Value >= OsuGameBase.SAMPLE_DEBOUNCE_TIME;

    if (enoughTimePassedSinceLastPlayback)
    {
        PlayHoverSample();
        lastPlaybackTime.Value = Time.Current;
    }

    return false;
}
```

去抖时间**全局共享**（存于 `SessionStatics` 的 `LastHoverSoundPlaybackTime`，L25-L28），多个按钮快速划过只响一次；按住鼠标（滚动/拖拽）不发声。`DefaultRankDisplay` 复用同一常量（L91）。

**可移植**：`AudioBufferSourceNode.playbackRate = 1 ± 0.02` 等价 `Frequency.Value`，每次新建 source 等价 `GetChannel()`；20ms 去抖与两组音高范围可直接照抄；并发 2 + 抢占最旧可用长度 2 的活跃 source 数组实现。**不可移植**：Bass 的抢占语义需自管。`Sample.Balance` 在 `OsuFocusedOverlayContainer` 中用于定位弹窗音效（L131、L141），对应 `StereoPannerNode`。

### 2.7 数字与成绩（RollingCounter / ScoreCounter / Combo / Rank）

路径：`osu.Game/Graphics/UserInterface/{RollingCounter,ScoreCounter,PercentageCounter}.cs`、`osu.Game/Screens/Play/HUD/{GameplayAccuracyCounter,ComboCounter,DefaultComboCounter,DefaultRankDisplay}.cs`、`osu.Game/Screens/Ranking/{ScorePanel,ResultsScreen}.cs`。未找到 `RollingCounterDisplayMode`、独立 `AccuracyDisplay`、独立 `Ranking` 类（见第 6 节）。

`RollingCounter<T>` 默认 `RollingDuration => 0`、`RollingEasing => Easing.OutQuad`、`IsRollingProportional => false`（`RollingCounter.cs#L37-L48`），变换触发（L156-L164）：

```csharp
protected virtual void TransformCount(T currentValue, T newValue)
{
    double rollingTotalDuration =
        IsRollingProportional
            ? GetProportionalDuration(currentValue, newValue)
            : RollingDuration;

    this.TransformTo(nameof(DisplayedCount), newValue, rollingTotalDuration, RollingEasing);
}
```

"滚动"是逐帧改数值，由 `DisplayedCount` setter 调 `UpdateDisplay()` 重排文本（L55-L66）。

| 计数器 | 时长 | 缓动 | 结论 |
|---|---|---|---|
| `ScoreCounter` | 1000ms | `Easing.Out` | `ScoreCounter.cs#L15-L16` |
| `PercentageCounter` | 375ms | `OutQuad` | `PercentageCounter.cs#L17` |
| `GameplayAccuracyCounter` | 375ms | `OutQuad` | 继承 `PercentageCounter`，**无** 200ms 覆盖 |
| `ComboCounter` | 0ms | `OutQuad` | 只重写 `GetProportionalDuration`，数字瞬变 |

`PercentageCounter.GetProportionalDuration` 为 `Math.Abs(current - new) * RollingDuration * 100`（L33-L36），但因未开启 proportional 而不生效。`GameplayAccuracyCounter` 只增加 `AccuracyDisplayMode`（`Standard / MaximumAchievable / MinimumAchievable`，L53-L63）与初始 `FinishTransforms`（L50）。

> 纠正误解：accuracy HUD 不是 200ms，而是继承的 375ms；本快照未找到任何 200ms 覆盖。

`DefaultRankDisplay` 两层节流（`DefaultRankDisplay.cs#L40`、L73-L106）：

```csharp
private const int time_between_changes = 1500;

protected override void Update()
{
    base.Update();

    var currentRank = scoreProcessor.Rank.Value;

    if (currentRank == displayedRank)
        return;

    if (Time.Current - lastChangeTime >= time_between_changes || scoreProcessor.HasCompleted.Value || currentRank == ScoreRank.F)
        updateRank(currentRank);
}
```

即评级最快每 1500ms 更新一次（完成或掉到 F 时立即），升降音共用 20ms 去抖（L91）。

`ScorePanel` 常量与展开编排（`ScorePanel.cs#L31-L76`、L277-L301）：

```csharp
public const double RESIZE_DURATION = 200;
public const double TOP_LAYER_EXPAND_DELAY = 100;
private const double top_layer_expand_duration = 200;
private const double content_fade_duration = 50;

audioContent.ResizeTo(Size, RESIZE_DURATION, Easing.OutQuint);

using (BeginDelayedSequence(topLayerExpanded ? 0 : RESIZE_DURATION + TOP_LAYER_EXPAND_DELAY))
{
    topLayerContainer.MoveToY(-EXPANDED_TOP_LAYER_HEIGHT / 2, top_layer_expand_duration, Easing.OutQuint);
    middleLayerContainer.MoveToY(EXPANDED_TOP_LAYER_HEIGHT / 2, top_layer_expand_duration, Easing.OutQuint);
    topLayerContent?.FadeIn(content_fade_duration);
}
```

节奏为"200ms 变大 → 等 100ms → 200ms 抽出上下层 → 内容 50ms 淡入"，颜色同步用 `FadeColour(..., 200, OutQuint)`（L250-L251）。`ResultsScreen`：背景模糊 10、250ms 变色、`bottomPanel.FadeTo(1,250)`、`popInSample.Play()`（L393-L406）；退场 `FadeOut(100)`（L419）；展开面板 `MoveToX(..., 400, OutElasticQuarter)`、收缩面板 `FadeOut(150, OutQuint)`、背景 `FadeColour(..., 400, OutQuint)`（L455-L463）。

**可移植**：`animateValue(from, to, duration, easing, onUpdate)` 复刻滚动，配合 `font-variant-numeric: tabular-nums` 防抖动；1000/375/0ms 与 200/100/200/50、250/100/400/150 可直接组成"节奏谱"。**注意**：`BeginDelayedSequence` 是绝对时间偏移，WAAPI 用 `delay`/`startTime`，不要嵌套 `setTimeout`（会漂移）。

### 2.8 可复用交互组件（按钮 / Tab / 可点击容器）

路径：`osu.Game/Graphics/UserInterface/{OsuButton,OsuAnimatedButton,OsuTabControl}.cs`、`osu.Game/Graphics/Containers/OsuClickableContainer.cs`、`osu.Framework/Graphics/UserInterface/{TabControl,TabItem}.cs`。`Button.cs` 只是过时兼容壳；`ClickableContainer` 只有 `Action`/`Enabled`/`TriggerClick()`，没有视觉状态机。

`OsuButton` 参数：hover 起手 `FadeTo(0.2f, 40, OutQuint)`、尾段 `.Then().FadeTo(0.1f, 800, OutQuint)`、离开 `FadeOut(800, OutQuint)`、点击闪光 `FadeOutFromOne(500, OutQuint)`、按下 `ScaleTo(0.9f, 4000, OutQuint)`、抬起 `ScaleTo(1, 1000, OutElastic)`、禁用 `FadeColour(dimColour, 200, OutQuint)`（`OsuButton.cs#L128-L177`）：

```csharp
protected override bool OnHover(HoverEvent e)
{
    if (Enabled.Value)
    {
        Hover.FadeTo(0.2f, 40, Easing.OutQuint)
             .Then()
             .FadeTo(HoverLayerFinalAlpha, 800, Easing.OutQuint);
    }

    return base.OnHover(e);
}
```

4000ms 按下缩放不是笔误：按住期间极缓慢持续缩小形成"蓄力"，松开时 1000ms 弹性回弹。`OsuAnimatedButton` 是另一套：hover 500ms `OutQuint`（L101-L111）、闪光 800ms `OutQuint`（L119）、按下 `0.75`/2000ms（L125）、抬起 1000ms `OutElastic`（L131）；程序化点击额外 `hover.FadeOutFromOne(1600)`（L116-L117）。

音效由组件自带：`OsuButton` 构造时按 `HoverSampleSet` 挂 `HoverClickSounds`（L118-L119），`OsuClickableContainer` 在 `load()` 中挂 `HoverSounds`（L57-L61）；点击音默认只对左键播放（`HoverClickSounds.cs#L33-L55`）。

`OsuTabItem` 是 `OsuTabControl.cs` 内的**内嵌类**（L103），无独立文件，`TRANSITION_LENGTH = 500`（L121）：

```csharp
protected virtual void FadeHovered()
{
    Bar.FadeIn(TRANSITION_LENGTH, Easing.OutQuint);
    Text.FadeColour(Color4.White, TRANSITION_LENGTH, Easing.OutQuint);
}

protected virtual void FadeUnhovered()
{
    Bar.FadeTo(IsHovered ? 1 : 0, TRANSITION_LENGTH, Easing.OutQuint);
    Text.FadeColour(IsHovered ? Color4.White : AccentColour, TRANSITION_LENGTH, Easing.OutQuint);
}
```

选中时加粗并播 `UI/tabselect-select`（L206-L221）。下划线不是缓动属性，而是**每帧朝目标插值**（L94-L101）：

```csharp
if (strip.Colour.MaxAlpha > 0)
    strip.Width = Interpolation.ValueAt(Math.Clamp(Clock.ElapsedFrameTime, 0, 1000), strip.Width, StripWidth, 0, 500, Easing.OutQuint);
```

这是帧率无关的指数趋近，等效时间常数约 500ms，Web 端极值得抄（见第 5 节）。选择逻辑在 framework（`TabControl.cs#L203-L231`、L380-L431）：`Current` 变化时旧项 `Active.Value=false`、新项 `=true`，用户点击走 `SelectTab → selectTab → OnActivatedByUser()`。

**强烈可移植**：hover 40+800ms、按下 4000ms、回弹 1000ms `OutElastic`、Tab 500ms `OutQuint` 与逐帧插值下划线。**可移植**：`HoverSounds` 作为无绘制组件挂任意容器。**不可移植**：`TabItem.Active` 与 `Current` 的双向 `Bindable` 同步，Web 端需显式 `setActiveTab()`。

## 3 源码路径 ↔ 机制 ↔ 可移植结论 总表

| 模块 | 代表源码路径 | 核心机制 | 可移植结论 |
|---|---|---|---|
| 绘制体系 | `osu.Framework/Graphics/Drawable.cs`、`Containers/{CompositeDrawable,Container}.cs` | `LoadState` 阶段、`Content`/`InternalChildren` 分层、先子后父更新 | 结构可移植；加载/DI 不可移植 |
| 变换动画 | `osu.Framework/Graphics/Transforms/*.cs`、`Graphics/Easing.cs` | 绝对时间原点 + `Transform` 队列 + `TransformSequence` | 高度可移植，建议自建小引擎 |
| 输入 | `osu.Framework/Input/{InputManager,MouseButtonEventManager}.cs` | 逆序队列、前向阻断、down/up 成对点击、250ms/10px | 机制可移植，事件源换成 Pointer Events |
| 页面栈 | `osu.Framework/Screens/{Screen,ScreenStack}.cs`、`osu.Game/Screens/OsuScreen.cs` | 四钩子生命周期、`Expire()` 挂起、逐屏自写转场 | 状态机可移植；无统一时长可抄 |
| Overlay | `VisibilityContainer`、`WaveContainer`、`WaveOverlayContainer`、`FullscreenOverlay` | 两态 + `PopIn/PopOut`、800/500ms 波浪 | 可移植（简化波浪） |
| 音效 | `Sample*.cs`、`SamplePlaybackHelper.cs`、`Hover*Sounds.cs` | 并发 2 + 抢占最旧、20ms 全局去抖、随机音高 | Web Audio 可完整复刻 |
| 数字/成绩 | `RollingCounter`、`ScoreCounter`、`PercentageCounter`、`ScorePanel`、`ResultsScreen` | 缓动数值 → setter 重排文本；多段延迟编排 | 可移植（数值动画 + 节奏谱） |
| 交互组件 | `OsuButton`、`OsuAnimatedButton`、`OsuTabControl`、`HoverSounds` | 40/800/4000/1000ms、500ms Tab、逐帧插值下划线 | 高价值，优先移植 |

## 4 适合 / 不适合迁移清单

**适合迁移（按性价比排序）**
1. `OsuButton` 的 hover 40ms + 800ms、按下 4000ms `OutQuint`、抬起 1000ms `OutElastic` —— 参数明确、实现成本低、手感收益最大。
2. `OsuTabControl` 的 500ms `OutQuint` 与"每帧向目标插值"的下划线 —— 无需动画库，rAF 十余行。
3. `WaveContainer` 的 800/500ms 波浪 + 内容层 `OutQuint` —— 用 4 个 `div` 即可近似。
4. `RollingCounter` 的"缓动数值 → 重排文本"与 1000/375ms —— 通用工具函数。
5. `ScorePanel` 的 200/100/200/50 与 `ResultsScreen` 的 250/100/400/150 —— 现成节奏谱。
6. hover 20ms 全局去抖、随机音高 ±2%/±1%、并发 2 —— 几十行 Web Audio 代码。
7. 输入阈值 250ms/10px 与 down/up 成对点击语义 —— 提升触控/鼠标一致性。

**不适合迁移（或只可概念移植）**

1. `Transformable` 的属性拦截、`BeginAbsoluteSequence` 递归、`Bindable` 双向绑定 —— C# 语言/框架能力，Web 端成本远高于收益。
2. `ScreenStack.Expire()` 与 `LifetimeEnd` 时钟语义 —— 用移除 DOM / `AbortController` 替代即可。
3. `SampleBassFactory` 的 Bass 抢占、`.NET` 依赖注入与 `LoadState` 异步阶段 —— 无对应物。
4. `OsuFocusedOverlayContainer` 的全局遮挡层与预览音轨管理 —— 需按产品需求重写，而非照搬。
5. `PassThroughInputManager` 的树级输入阻断 —— 用 `stopPropagation` + 穿透标记近似，不要试图完整复刻。

## 5 对原生 JS / CSS / WAAPI 的移植映射建议

### 5.1 变换引擎：一个 30 行的最小实现

用"每对象维护 `nextStartTime` + 变换数组 + 单个 rAF"替代 `Transformable`，属性写入统一走 `apply` 回调：

```js
function createAnimator() {
  const transforms = [];
  let nextStartTime = performance.now();
  const tick = (now) => {
    for (let i = transforms.length - 1; i >= 0; i--) {
      const t = transforms[i];
      if (now < t.start) continue;
      const p = Math.min(1, (now - t.start) / (t.end - t.start));
      t.apply(t.from + (t.to - t.from) * t.easing(p));
      if (p >= 1) transforms.splice(i, 1);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return { add(t) { t.start = nextStartTime; t.end = nextStartTime + t.duration; transforms.push(t); nextStartTime = t.end; } };
}
```

- `Then()` = 不清空 `nextStartTime`；`Delay(ms)` = `nextStartTime += ms`；`Loop(n)` = 把同一批变换复制 n 份并平移时间。
- CSS 侧建议只动画 `transform` / `opacity` / `filter`，并加 `will-change`；颜色用 CSS 变量 + `transition` 或逐帧写 `style.setProperty`。
- 不推荐用 `setTimeout` 串联动画（后台标签页会漂移）；统一用 `Animation.startTime` 或时间戳判断。

### 5.2 缓动

`OutQuint` 直接用函数：`p => 1 - Math.pow(1 - p, 5)`；`OutBack`：`p => 1 + 2.70158 * Math.pow(p - 1, 3) + 1.70158 * Math.pow(p - 1, 2)`；`OutElastic` 按第 2.2 节公式翻译。需要与 CSS 混用时，用 `element.animate(keyframes, { easing: 'linear' })` + 逐帧自算，避免两套缓动叠加。

### 5.3 输入

- 命中：`document.elementsFromPoint(x, y)` 返回的就是"最上层优先"，等价于 osu 反转后的位置队列；逐层检查 `data-hit` 与 `pointer-events`。
- 点击：记录 `pointerdown` 的命中栈，`pointerup` 时取交集且位移 ≤10px 才触发 `click`；位移 >10px 进入拖拽并抑制点击。
- hover：维护 `Set<hoveredEl>`，每次 `pointermove` 用命中栈 diff，进入/离开成对派发；不能依赖 `mouseenter/mouseleave`（子元素会抖动）。
- 去抖与节流：滚动/拖拽期间（`hasAnyButtonPressed`）不播 hover 音，与原实现一致。

### 5.4 页面栈与 Overlay

- 页面栈用数组 `[screenA, screenB]`，`push` 时给 A 加 `data-suspended`（`display:none` 或 `visibility:hidden`），`pop` 时恢复；`OnExiting` 的"阻止退出"用返回值 `false` 表达。
- Overlay 用 `dialog` 或 `div[role=dialog]`：打开时 `document.body.style.overflow='hidden'`（滚动锁）、焦点移入并做焦点陷阱、关闭时恢复；波浪用 4 个 `div` 各自 `animate([{transform:'translateY(-100%) rotate(13deg)'},{transform:'translateY(0)'}], {duration:800, easing:'cubic-bezier(0.39,0.575,0.565,1)', fill:'both'})`。
- 退场必须等待 `Promise.allSettled(animations.map(a => a.finished))`，再移除 DOM；对应 `PopOut().OnComplete(...)`。

### 5.5 音效

- `AudioContext` 单例 + `AudioBuffer` 缓存；每次播放 `createBufferSource()`，`playbackRate.value = 1 + (Math.random()*2-1)*0.02`（hover）/`*0.01`（click）。
- 并发上限 2：维护活跃 source 数组，超出时 `stop()` 最早者并 `splice`。
- 全局去抖：`let lastHover = 0; if (now - lastHover < 20) return;`，与 osu 的 `SAMPLE_DEBOUNCE_TIME` 对齐。
- 首次交互后 `await ctx.resume()`（浏览器自动播放策略），并在 `visibilitychange` 时暂停/恢复。

### 5.6 数字与成绩

- `animateValue(from, to, duration, easing, onUpdate)`：每帧 `onUpdate(Math.round(v))`，元素用 `font-variant-numeric: tabular-nums` 且固定 `min-width` 防抖。
- 结算编排用 WAAPI 的 `delay` 表达绝对偏移（`RESIZE_DURATION + TOP_LAYER_EXPAND_DELAY = 300ms`），不要嵌套 `setTimeout`。

## 6 待确认项

| 项 | 状态 | 说明 |
|---|---|---|
| `RollingCounterDisplayMode` | **未找到** | 已检索 `osu.Game/Graphics/UserInterface` 与 `osu.Framework/Graphics/UserInterface` 目录，无此类/枚举 |
| `DelayBeforeStart` / `DelayAfterEnd` | **未找到** | 已下载源码全量检索 0 命中 |
| 独立 `AccuracyDisplay` 类 | **未找到** | 对应实现为 `GameplayAccuracyCounter` / `DefaultAccuracyCounter` |
| 独立 `Ranking` 类 | **未找到** | 结算相关为 `ResultsScreen`、`ScorePanel`、`DefaultRankDisplay` |
| `GameplayAccuracyCounter` 的 200ms | **未确认/已否定** | 该文件无时长覆盖，实际继承 375ms；200ms 说法无源码出处 |
| osu! 各屏转场时长 | **分散未穷举** | 本报告只确认 `OsuScreen` logo 300ms；其余屏（Select、SongSelect 等）未逐一抓取 |
| `FullscreenOverlay` 边缘效果具体实现 | **未确认** | 只确认 `FadeEdgeEffectTo` 的 800/500ms 与 0.2 目标值，未读边缘着色器 |
| master 后续变更 | **不可控** | 快照为 2026-11-19；上游改动后行号会失效，结论按语义仍成立 |

## 7 TAPIN Motion System 的实际采用机制（本轮落地）

本节不是新的源码研究，而是把第 2～5 节的结论映射到 TAPIN 现有实现，逐条说明「采用了什么、落在哪个文件、为什么这样落」。

### 7.1 采用清单

| osu! 机制 | 源码依据 | TAPIN 实现 | 落点 |
|---|---|---|---|
| 绝对时间轴 + `Then()` 串行 | `TransformSequence.cs`（`Delay`/`Then` 只推进 `nextStartTime`） | 所有动画用 WAAPI `delay` 表达偏移，不嵌套 `setTimeout` 串行动画 | `js/motion.js` `enterPage` / `reveal` |
| 并行变换 / 分组编排 | `Transformable` 的每属性独立队列 | 同一元素多层 `animate()` 与多个元素同时 `animate()`，由 `fill:'both'` 保持终态 | `pageOut` 碎片退场 + 内容退场 |
| `Easing.OutQuint/OutQuad/InCubic/OutBack` | `osu.Framework/Graphics/Easing.cs` | `EASE` 表：`out`/`outQuint`/`outQuad`/`outBack`/`inQuad`/`inCubic`/`inOutQuint`，另加 `rank`（OutBack 强化）与 `combo`（轻回弹） | `js/motion.js` 顶部 `EASE` |
| `Screen.OnEntering/OnExiting` 的可编排钩子 | `OsuScreen.cs` | `App.go()` 依次执行：`beginNav()` → 旧屏 `pageOut` → render → `Geo.attach` → `enterPage` | `js/app.js` `go()` |
| `ScreenStack` 单一活动屏 | `ScreenStack.cs` | 只给一个 `.screen` 加 `is-active`；旧屏 DOM 保留但 `display:none`，供返回时复用 | `js/app.js` `go()` |
| `Expire()` 后清理 | `Screen.cs` | 旧屏快照 `.screen-ghost` 在淡出 `finished` 后移除；路由切换前调用页面 `cleanup` 与 `Geo.unmount` | `pageOut` / `App.go` |
| 转场互斥（最新任务优先） | `ScreenStack` 串行 push/pop | `navToken = {id, alive}`；每次导航 `beginNav()` 递增编号并作废旧快照动画，旧任务回调一律 `current(token)` 校验后丢弃 | `js/motion.js` `beginNav/current` |
| 按钮按下/抬起状态机 | `OsuButton.cs#L128-L177`（按下缓慢缩小、抬起弹性回弹） | `bindPress` 维护 `is-pressed` + WAAPI `scale`（按下 90ms `outQuad`、抬起 240ms `outBack`），`pointerdown/up/cancel/leave` 与键盘 `Enter/Space` 统一处理 | `js/motion.js` `bindPress` |
| `OutElastic` 评级弹出 | `ResultsScreen` 的 `OutElasticQuarter` | 结算评级 520ms `EASE.rank`（`cubic-bezier(0.16,1.32,0.3,1)`），随后 FULL COMBO/统计分级补齐 | `js/motion.js` `reveal` + `js/screens-study.js` |
| `RollingCounter` 缓动数字 | `RollingCounter.cs` | `countTo` 用 rAF + `tabular-nums` 逐帧写文本，时长 520ms | `js/motion.js` `countTo` |
| `ScorePanel` 多段延迟节奏谱 | `ScorePanel.cs#L383-L390` | 结算揭晓序列使用 `reveal(node, delay)` 绝对偏移：0/230/380/560/640/760/830/890/950ms | `renderResult` |
| 每帧向目标插值（Tab 下划线） | `OsuTabControl.cs#L94-L101` | 碎片视差用 rAF 汇总指针位置，写入 `--tx/--ty` CSS 变量（仅 transform 合成层） | `js/geo.js` `parallax` |
| 输入 250ms/10px 点击判定 | `MouseButtonEventManager` | 学习页「下一步」防连点阈值 260ms；按压取消用 `pointercancel/pointerleave` | `js/screens-study.js` `goNext` / `bindPress` |
| `PassThroughInputManager`（不阻断交互） | `PassThroughInputManager.cs` | 几何碎片层 `pointer-events:none`，所有点击热区保持完整矩形 | `css/wf.css` `.geo` |

### 7.2 明确不采用的部分

1. **`Transformable` 的属性拦截与 `BeginAbsoluteSequence` 递归**：Web 端用 WAAPI `delay` 即可得到同样的绝对时间语义，不需要自建时钟树。
2. **`Bindable` 双向绑定**：TAPIN 的状态是显式单向渲染（`Screens[name].render()` 全量重建 + 局部 patch），不引入绑定层。
3. **`ScreenStack.Expire()` 的延迟销毁时钟**：用 DOM 移除 + `cleanup` 函数替代。
4. **整屏波浪 Overlay**：TAPIN 的弹层采用几何碎片 + 遮罩淡入，不引入 `WaveContainer` 的 4 层斜切波浪，避免与几何视觉语言冲突。

### 7.3 与 osu! 的差异（有意为之）

- osu! 的转场分散在各 Screen 的 `OnEntering` 里；TAPIN 把转场收敛为系统级 `enterPage/pageOut`，页面只提供语义方向（`DIR` 表），保证全站运动秩序一致。
- osu! 的 hover 音与点击音由组件自带；TAPIN 由 `W.Audio` 统一在 `bindPress` 的成功分支触发，避免同一次点击出现双音。
- osu! 的评级节流是 1500ms；TAPIN 结算是一次性揭晓，不做运行中评级刷新，因此不采用节流。

### 7.4 已验证的运行结果

- 首页 10 个碎片入场后仍保留设计透明度（0.5/0.85/0.35 等），修复了动画结束清空 inline opacity 的问题。
- 首页 → 词书 → 首页 → 学习页连续切换后 `.screen-ghost` 数量为 0，无残影叠层。
- 学习页 4 个选项、5 个碎片正常渲染，console 0 error。
- 通知状态条与「我的」页状态一致（时段外 09:00 恢复），console 0 error。


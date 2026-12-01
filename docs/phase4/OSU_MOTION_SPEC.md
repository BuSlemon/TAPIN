# OSU 动效规范研究（TAPIN 阶段 4.1 · 只读）

> 研究日期：2026-11-21（Asia/Shanghai）
> 上游文档：`OSU_SOURCE_CODE_MAP.md`（源码行号）、`OSU_FRONTEND_ANALYSIS.md`（页面布局）、`OSU_INTERACTION_SPEC.md`（输入与状态）
> 本篇只回答：**osu! lazer 的动画由哪些参数构成、如何编排、如何打断**。TAPIN 最终采用什么参数属 4.2，不在本篇决定。

---

## 0. 证据与测量方法

| 等级 | 含义 | 本篇对应 |
|---|---|---|
| A | 指定资料截图/动图直接可见 | 观感、层级、出现顺序；毫秒值为目测 |
| B | 实机观察/逐帧 | **0 条**（未运行客户端） |
| C | 源码常量/公式 | 全部毫秒值、尺寸、缓动名 |
| D | 多证据推断 | 同组替换、标题楔形时长换算 |
| E | 未验证 | `SAMPLE_DEBOUNCE_TIME`、`back_const`、`OutExpo` 公式、`Panel.DURATION` 数值 |

**测量方法与误差：**

1. **C 级毫秒值**：直接读取源码常量，无误差；但行号仅对 2026-11-21 master 快照有效。
2. **A 级毫秒值**：由社区帖动图/截图序列目测，未取得原始帧率与录屏文件，误差按 **±3–5%** 估计；不写入“官方参数”。
3. **D 级时长**：由常量之间的除法/叠加推导（如 `ENTER_DURATION / 3`），标注推导过程。
4. 本篇**不提供**“手感校准值”。TAPIN 的最终时长必须在 4.3 之后用浏览器 Performance 面板实测校准。

> 缓动公式转录说明：osu! 源码用 C# 重复乘法书写（C# 的 `^` 是异或运算符，不能表示幂）。本篇统一改写为数学式 `1-(1-t)^n`，并标注对应源码行。

---

## 1. 全局动画基础

### 1.1 缓动函数（C）

| 名称 | 数学式 | 源码位置 | 用途 |
|---|---|---|---|
| OutQuad | `1-(1-t)^2` | `DefaultEasingFunction.cs` L57 | 通用快出 |
| OutCubic | `1-(1-t)^3` | 同文件 L63 | 中等减速 |
| OutQuart | `1-(1-t)^4` | 同文件 L68 | 通知闪光淡出 |
| **OutQuint** | `1-(1-t)^5` | 同文件 L85 | **osu! 最常用**：屏幕淡出、按钮悬停、面板尺寸 |
| OutExpo | 转录不完整，**不采用** | 同文件 L90 | — |
| OutBack | 带回弹超调（`back_const` 数值待复核） | 同文件 L149 | 强调出现 |
| OutElastic | 指数衰减正弦超调（常数待复核） | 同文件 L126 | 奖章圆盘缩放 |
| OutElasticQuarter | Elastic 的四分之一幅度变体（公式未取证） | 枚举/调用处 | 结算面板横向展开 |
| OutSine / InSine | 正弦缓入缓出 | `WaveContainer.cs` L23-24 | 波浪容器显隐 |

> `OutExpo` 与 `OutElastic` 的具体常数本次未逐行复核，4.2 若需使用必须重新抓取源码，不得凭记忆填写。

### 1.2 动画分组与打断（C/D）

| 机制 | 事实 | 证据 |
|---|---|---|
| 分组键 | `TargetGrouping` 默认等于 `TargetMember`（每个属性独立一组），可覆写让多属性共享一组 | C（`Transform.cs` L44/L56） |
| 跟踪器 | 每个分组一个 `TargetGroupingTransformTracker`，首次使用时创建 | C（`Transformable.cs` L103-136） |
| 起始时间 | `Clock?.CurrentTime + TransformDelay` | C（同文件 L35/L40） |
| 同组替换 | 同组后加入的变换替换先前**未完成**变换 | D（Tracker 内部未读） |
| 移除 | 变换完成后从 tracker 移除 | C（同文件 L168） |

**结论**：osu! 的“不打架”来自分组，而不是到处 `cancel()`。TAPIN 的动画层必须能声明“这两个属性属于同一动画组”，并保证新动画替换旧动画而不是叠加。

### 1.3 时长梯度（C，归纳）

| 档位 | 典型值 | 使用场景 |
|---|---|---|
| 瞬时 | 50ms | 结算卡内容淡入 |
| 快 | 100–200ms | 通知退场、禁用变色、面板收缩、圆环出现 |
| 中 | 250–400ms | 屏幕淡出、统计面板、结算展开、背景变色 |
| 慢 | 500–600ms | 按钮悬停、通知进退、屏幕进场 |
| 长 | 800–900ms | 波浪容器出现、奖章缎带 |
| 编排级 | 3000–4650ms | 结算圆环填充与覆盖层恢复 |

---

## 2. 页面级动效

| 场景 | 参数 | 证据 |
|---|---|---|
| 屏幕淡出 | `FadeOut(300, OutQuint)`（SongSelect） | C（`SongSelect.cs` L707/L715） |
| 屏幕恢复 | `FadeIn(300, OutQuint)`（`OnResuming`） | C（同文件 L683-701） |
| 进场 | SongSelect `FadeIn()`（默认时长，未覆写） | C（同文件 L675-681） |
| 场景栈转场 | `ScreenStack` **不提供**转场动画，仅 `OnEntering/Suspend/Expire` | C（`ScreenStack.cs` L117/L179-180） |
| 结算进场 | 背景 `FadeColour(Gray(0.5), 250)` + 播 `UI/overlay-pop-in` | C（`ResultsScreen.cs` L393-406） |
| 结算离场 | `FadeOut(100)`；统计面板可见则先 `Hide()` | C（同文件 L408-419） |
| 结算背景模糊 | `BACKGROUND_BLUR = 10` | C（同文件 L41） |
| 主菜单 | `HideOverlaysOnEnter` 仅在 `Initial` 态为真 | C（`MainMenu.cs` L56） |

**结论（C）**：页面转场是**页面自己的责任**，框架只做生命周期。TAPIN 的 Router 不应内建全局转场，否则无法为学习会话这类沉浸页做不同的进场。

---

## 3. 组件级动效

### 3.1 按钮与面板

| 元素 | 参数 | 证据 |
|---|---|---|
| 按钮悬停进入 | `FadeIn(500, OutQuint)`，底色 `White.Opacity(0.1)` | C（`OsuAnimatedButton.cs` L26/L103） |
| 按钮悬停离开 | `FadeOut(500, OutQuint)` | C（同文件 L109） |
| 按钮禁用 | `FadeColour(DimColour, 200, OutQuint)` | C（同文件 L95） |
| 面板折叠箭头 | 展开 `FadeIn(DURATION/2, OutQuint)`，收起 `FadeOut(DURATION, OutQuint)`；`DURATION` 数值未取证 | C（`PanelBeatmapSet.cs` L181-187）；数值 **E** |
| 面板选中辉光 | 横向渐变 `accent → 0.5` 透明度 | C（`Panel.cs` L326） |
| 面板高度 | `CarouselItem.DEFAULT_HEIGHT * 1.6` | C（`PanelBeatmapSet.cs` L39） |

### 3.2 标题楔形与元数据

| 元素 | 参数 | 证据 |
|---|---|---|
| 进入/离开时长常量 | `ENTER_DURATION = 600` | C（`SongSelect.cs` L84） |
| 标题楔形淡入/淡出 | `ENTER_DURATION / 3 ≈ 200ms`，`Easing.In` | C（`BeatmapTitleWedge.cs` L210/L216）；换算为 **D** |
| 标题楔形圆角 | `corner_radius = 10` | C（同文件 L35） |
| 元数据楔形过渡 | `transition_duration = 300` | C（`BeatmapMetadataWedge.cs` L260） |
| 超长标题 | `MarqueeContainer` 跑马灯 | C（`BeatmapTitleWedge.cs` L56-59） |

> 注意：`ENTER_DURATION/3 = 200ms`，不是 100ms。旧记录中的 100ms 无依据，弃用。

### 3.3 波浪容器（全屏色块背景）

| 元素 | 参数 | 证据 |
|---|---|---|
| 出现 | `APPEAR_DURATION = 800`，`OutSine` | C（`WaveContainer.cs` L19-24） |
| 消失 | `DISAPPEAR_DURATION = 500`，`InSine` | C（同文件） |
| 内容位移 | `MoveToY(0, 800, OutQuint)` | C（同文件 L128） |
| 阴影 | `SHADOW_OPACITY = 0.2` | C（同文件 L21） |
| 未加载时 | PopIn/PopOut 时长 0，跳过动画 | C（同文件 L184-188） |

### 3.4 列表滚动（视觉参数）

| 参数 | 值 | 证据 |
|---|---|---|
| ClampExtension | 500px（越界回弹余量） | C（`ScrollContainer.cs` L90） |
| DistanceDecayDrag | 0.0035 | C（同文件 L100） |
| DistanceDecayScroll | 0.01 | C（同文件 L105） |
| DistanceDecayJump | 0.01 | C（同文件 L110） |
| 越界回弹衰减 | 0.012 | C（同文件 L95） |
| 速度截断 | 0.1 | C（同文件 L378） |
| 滚动条 | 宽 10，内边距 3 | C（`OsuScrollContainer.cs` L32-33） |
| 面板间距 | `SPACING = 3f` | C（`BeatmapCarousel.cs` L53） |
| 取图延迟 | 50ms | C（`PanelBeatmapSet.cs` L202） |

> 这些是**物理衰减系数**，不能直接映射为 CSS `transition`。4.2 需说明 TAPIN 是用原生滚动、自定义惯性，还是仅借用“回弹余量/滚动条尺寸”。

---

## 4. 结算编排（TAPIN 最重要的参考）

### 4.1 总体时间轴（C）

| 时间 | 事件 | 时长/参数 |
|---|---|---|
| 0ms | 背景变灰 | 250ms（`FadeColour(Gray(0.5))`） |
| 0ms | 准确率圆环出现 | `APPEAR_DURATION = 200` |
| 450ms | 圆环开始填充 | `ACCURACY_TRANSFORM_DELAY = 450` |
| 1500ms | 评级文字出现 | `TEXT_APPEAR_DELAY = 1500`（圆环填充到一半） |
| 3450ms | 圆环填充结束 | `ACCURACY_TRANSFORM_DURATION = 3000` |
| 3650ms | 圆环总时长 | `TOTAL_DURATION = 200+450+3000` |
| 150ms（相对圆环） | 评级圆点开始 | `RANK_CIRCLE_TRANSFORM_DELAY = 150` |
| 800ms | 评级圆点填满 | `RANK_CIRCLE_TRANSFORM_DURATION = 800` |
| 4650ms | 覆盖层输入恢复 | `TOTAL_DURATION + 1000` |

### 4.2 评级与掌声

| 事实 | 说明 | 证据 |
|---|---|---|
| 评级枚举 | 仅 `D/C/B/A/S/SH/X/XH` | C（`ScoreRank.cs` L14-36） |
| 无 SS/SSS/SSS+ | 与 TAPIN 舞萌式评级**冲突** | C |
| 掌声 | 按评级切换样本，`>= B` 才用 legacy 掌声 | C（`ResultsScreen.cs` L259-289） |
| 奖牌粒子 | 圆环半径 `0.2`，评级圆点半径 `0.05`，间距 `2.0/360` | C（`AccuracyCircle.cs`） |

### 4.3 ScorePanel 展开/收起（C）

| 参数 | 值 |
|---|---|
| 收缩尺寸 | 130 × 385 |
| 展开尺寸 | 360 × 586 |
| 展开顶栏高度 | 53 |
| 收缩顶栏高度 | 30 |
| RESIZE_DURATION | 200ms，`OutQuint` |
| TOP_LAYER_EXPAND_DELAY | 100ms |
| 顶栏位移 | ±53/2，200ms，`OutQuint` |
| 内容淡入 | 50ms |

### 4.4 结算面板整体展开/收起（C）

| 方向 | 位移 | 时长/缓动 | 收缩态 | 背景 |
|---|---|---|---|---|
| 展开 | `MoveToX(SIDE_PADDING)` | 400ms `OutElasticQuarter` | `FadeOut(150, OutQuint)` | `Gray(0.4)`，400ms |
| 收起 | `MoveToX(0)` | 250ms `OutElasticQuarter` | `FadeIn(150, OutQuint)` | `Gray(0.5)`，250ms |
| 统计项 | — | `FadeIn(250, OutQuint)` | — | — |
| 统计面板 | — | 进入 350ms / 退出 250ms，`OutQuint` | — | — |
| 侧边距 | `SIDE_PADDING = 20` | — | — | — |

> **展开比收起慢**（400 vs 250）是刻意的：展开是“给你看”，收起是“让开”。TAPIN 可直接借鉴这个非对称。

### 4.5 奖章揭晓（C）

| 时间 | 事件 | 参数 |
|---|---|---|
| 0 | 圆盘淡入 | 400ms |
| 0 | 圆盘缩放 | `ScaleTo(1, 800, OutElastic)` |
| 200 | 左右缎带展开 | `ResizeWidthTo(1, 900, OutQuint)` |
| 每 900 | 下一段揭晓 | `step_duration = 900` |
| 结束 | 淡出 | 500ms |
| 尺寸 | 圆盘 400，边框 5 | — |

---

## 5. 覆盖层与通知

| 元素 | 参数 | 证据 |
|---|---|---|
| 通知栏宽度 | 320 | C（`NotificationOverlay.cs` L38） |
| 通知栏过渡 | 600ms | C（同文件 L40） |
| 通知本体淡入 | `FadeInFromZero(200)` | C（`Notification.cs` L261） |
| 通知闪光 | `FadeOutFromOne(2000, OutQuart)` | C（同文件 L266） |
| 通知退场 | `FadeOut(600, Easing.In)`（主）+ `FadeOut(100)`（残留） | C（同文件 L280-282） |
| 通知背景 | `FadeIn(200, OutQuint)` | C（同文件 L442） |
| 通知圆角 | 6 | C（同文件 L67） |
| 通知分组间距 | 5 | C（`NotificationSection.cs` L110） |
| 覆盖层拖动 | `DragBlocksClick => false` | C（`OverlayContainer.cs` L44） |

**结论**：通知是“**200ms 进、600ms 出**”的非对称节奏，退场明显慢于进场——让用户来得及读完，同时不阻塞下一次推送。

---

## 6. 音效与动效的时间协同

| 场景 | 协同方式 | 证据 |
|---|---|---|
| 按钮悬停 | 淡入 500ms 与 hover 音同时启动（音效即时，视觉渐入） | C |
| 通知进出 | 600ms 过渡 + `notification-default` / `overlay-pop-out` | C |
| 结算进场 | 背景变色 250ms + `overlay-pop-in` | C |
| 奖章 | 圆盘/缎带分步调度，每步独立音效 | C/D |
| 屏幕离场 | 仅最后一屏播 exit 音，避免连退堆叠 | C |
| 未加载容器 | 跳过 PopIn/PopOut（时长 0），避免“无声闪一下” | C |

**TAPIN 约束**：音效是动效的**从属**，不是驱动。任何音效缺失、加载失败、浏览器禁止自动播放，都不得改变动画时长或阻塞状态迁移。

---

## 7. 可迁移性判定（供 4.2，不构成最终规范）

| osu! 动效 | 判定 | 理由 |
|---|---|---|
| OutQuint 500ms 悬停 | 可移植 | 与内容无关，适合按钮/列表 |
| 300ms 屏幕淡出 | 可移植 | 但需与 TAPIN 现有 `--t-dur` Token 对齐 |
| 结算非对称展开（400/250） | 可移植 | 结构清晰，可直接借用节奏 |
| 圆环 200+450+3000 编排 | 需改造 | 总长 3.65s 对 TAPIN 学习结算过长；应缩短填充，保留“延迟出评级文字”的信息节奏 |
| 评级圆点 150/800 | 可移植 | 与评级体系无关，是视觉语法 |
| osu! `ScoreRank` 枚举/掌声 | **不可移植** | 与 TAPIN 13 档评级、EXTRA、经验规则冲突 |
| 10px 背景模糊 | 需评估 | 移动端/低端机性能成本高 |
| 通知 200/600 非对称 | 可移植 | 与 TAPIN 通知栏体系天然契合 |
| 奖章 400/900/800/900/500 | 需改造 | 节奏偏长，TAPIN 成就系统可压缩 |
| 滚动物理衰减系数 | 需改造 | 属框架级滚动实现，不能直接写成 CSS |
| 波浪容器 800/500 | 需改造 | 可用于页面色块入场，但需与 TAPIN 低多边形视觉匹配 |

**必须避免的照搬：**

1. 不得把 3.65s 结算强制填满用于每一局学习。
2. 不得引入 osu! 评级符号与掌声素材。
3. 不得使用与 TAPIN 现有 Token 冲突的裸数值（须先对齐 `docs/tapin-motion-system.md` 与 `docs/design-system/MOTION_SYSTEM.md`）。
4. 不得用 JS 定时器堆叠动画；必须可中断、可清理、可降级（`prefers-reduced-motion`）。

---

## 8. 缺口清单

| 缺口 | 状态 | 处理 |
|---|---|---|
| B 级实机逐帧 | 无 | 4.2 不做“手感复刻”承诺，只做机制映射 |
| `OutExpo` 公式 | 转录不完整 | 不采用，需用时重新抓取 |
| `OutElastic` / `back_const` 常数 | 未逐行复核 | 标 E，4.2 若用须重取 |
| `Panel.DURATION` | 未取证 | 折叠箭头毫秒未知 |
| `OutElasticQuarter` 公式 | 未取证 | 只知用于结算横向展开 |
| 资料 A 动图帧率 | 未知 | A 级毫秒值误差 ±3–5%，不作为最终参数 |
| 触摸端动效 | 未研究 | 明确为后续阶段 |

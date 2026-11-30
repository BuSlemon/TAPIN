# WordFlow UI 现状分析与 osu! 交互机制移植方案（第一阶段）

> 只读调查产物。未修改任何生产代码。
> 配套源码研究：`docs/osu-lazer-ui-research.md`（osu / osu-framework 真实源码路径、类、方法与参数）。

## 0. 结论摘要

1. **技术栈不是 React**。项目是零依赖经典脚本 PWA：`index.html` 直接加载 `js/*.js`，`window.WF` 命名空间挂载 `Store / SRS / Questions / Grade / Audio / FX / Notify / App / Screens / U`；样式为手写 CSS 变量体系；交互用原生 DOM 事件；动画为 CSS keyframes + `setTimeout`；音效为 WebAudio 实时合成；持久化用 `localStorage`。因此移植目标应是 **Web Animations API + CSS + 事件委托**，而不是 React 状态机或引入 osu.Framework。
2. 现有 UI 已具备完整视觉体系与业务功能，但动效是"装饰性"的：**页面硬切换、动画不可中断、音效无并发限制、按钮没有按压/释放序列、结算节奏由分散定时器拼成**。
3. 移植重点（与用户要求逐条对应）：
   - 可中断的全局时间线（等价 `TransformSequence` / `Transform` 的 `StartTime/EndTime/Easing`）。
   - 页面交叉转场与转场期间输入锁（等价 `ScreenStack` 的 push/exit + `OnEntering/OnExiting`）。
   - 按钮 Hover / Pressed / Disabled 状态机（等价 `OsuButton` / `ClickableContainer`）。
   - 音效节流、并发预算与分组开关（等价 `SampleChannel` 生命周期管理）。
   - Combo 数字滚动/弹性（等价 `RollingCounter` / `ComboCounter`）。
   - 结算分阶段揭晓并与音效同步（等价 `Ranking`/成绩展示节奏）。
4. 不引入任何第三方动画/音效依赖；所有新增能力集中在 1 个 `js/motion.js` 与现有模块的少量改造点。

## 1. 现有技术栈与运行架构

| 层 | 实现 | 关键文件 |
|---|---|---|
| 入口 | 单页 `index.html`，`.phone > .viewport > section.screen` | `index.html` |
| 路由 | `App.go(name, params, opts)` 直接切换 `.is-active`，同步 render | `js/app.js:14-55` |
| 屏幕注册 | `W.Screens[name] = { render, mounted, key }` | `js/screens-*.js` |
| 音频 | WebAudio 振荡器 + speechSynthesis | `js/audio.js` |
| 粒子 | 单个 canvas，26 个尘埃 + 爆发粒子/环 | `js/fx.js` |
| 动效 | CSS keyframes / transition；JS 用 `setTimeout` 串时序 | `css/v3*.css`、`js/screens-study.js` |
| 数据 | `localStorage('wordflow.db.v1')`，SRS、队列、结算、设置 | `js/store.js` |
| 设置 | `settings.animation`、`backgroundFx`、`sfx.{enabled,volume,combo,result,haptic}` | `js/store.js:49-52` |

启动顺序：`Store.boot()` → `FX.init()` → `applySettings()` → 绑定导航/状态栏 → `App.go('home')` → 注册 SW（`js/app.js:177-194`）。

## 2. 现状缺陷与证据（按 osu! 机制归类）

| # | 问题 | 证据 | 影响 | 对应 osu! 机制 |
|---|---|---|---|---|
| A1 | 页面切换是硬替换：旧屏立即移除 `is-active`，新屏同步 render，无退场、无转场锁 | `js/app.js:26-50` | 切换闪烁、跳帧；快速连点导航时中间页 render 浪费；无"节奏感" | `ScreenStack` push/exit，`OsuScreen.OnEntering/OnExiting` |
| A2 | 弹层关闭用 `hidden` + 240ms 定时器，期间再次打开会被旧定时器隐藏 | `js/app.js:102-119` | 快速开关弹层出现空白或闪回 | `OverlayContainer` State 机（Showing/Visible/Hiding） |
| A3 | 学习页 12 处 `setTimeout` 串接自动朗读、退出、切题、结算、粒子和音效；离开页面不清理 | `js/screens-study.js:56,175,177,245,302,352,426,505-510` | 动画/音效在错误页面触发；连续答题时旧定时器与新题竞争 | `TransformSequence` 的 `ClearTransforms` / 生命周期取消 |
| A4 | 按钮只有 CSS `:active` 瞬时缩放，无按下/释放序列、无 hover、无 disabled 视觉 | `css/base.css:166`、`css/v3.css:96`、`css/v3-study.css:306` | 手感"发虚"；快速连点无节奏；禁用态与正常态难区分 | `OsuButton` 的 `Hover`/press 变换与 `Enabled` 绑定 |
| A5 | 音效无节流、无并发上限；`sfx.combo` / `sfx.result` 开关未被音频层读取 | `js/audio.js:104-180,229-234`；设置项见 `js/store.js:52`、`js/screens-profile.js:334-337` | 连点时音效叠加刺耳；关掉连击音仍会响 | `SampleChannel` 生命周期、`HoverClickSounds` 的集中管理 |
| A6 | Combo 只有类名 bump，无数字滚动/连续增长；高段位只换颜色 | `css/v3-study.css` `.sx-combo` 段；`js/screens-study.js` `updateCombo` | Combo 缺少音游级主视觉与增长反馈 | `RollingCounter`、`ComboCounter` |
| A7 | 结算节奏由 CSS `animation-delay` + 独立 `setTimeout` 驱动，未与音效/粒子统一 | `css/v3-result.css` `.rx-*`；`js/screens-study.js:503-510` | 刷新/中断后节奏错位；无法整体跳过 | `Ranking` 分阶段展示、`TransformSequence` 串行 |
| A8 | "减少动效"只覆盖部分 CSS；JS 定时器/粒子仍部分执行 | `css/base.css:289-299`、`v3.css:537-541`、`fx.js` | 低性能设备和系统设置下不够彻底 | osu! 的 `FrameStatistics`/性能预算思路（降级而非全禁） |
| A9 | 动画只跑 `transform/opacity` 的部分元素仍触发布局（文字宽度、grid 高度） | 学习页换题整体重渲染 | 连续答题时掉帧 | `Drawable` 的 drawable 层级与变换缓存思想 |

## 3. osu! 源码机制 → 本项目移植结论

> 详细路径、类名、方法与源码参数见 `docs/osu-lazer-ui-research.md`。以下为已确认可落地的结论。

1. **TransformSequence 的可取消串行序列**：每个动画有明确 `StartTime / EndTime / Duration / Easing`；`ClearTransforms` 可整体取消。→ `W.Motion` 用 WAAPI `Animation.cancel()` + 令牌（generation token）实现同样语义，切屏/换题时取消上一作用域的全部动画。
2. **Screen 生命周期**：`OnEntering / OnExiting / OnSuspending / OnResuming` 成对存在，转场有方向与时长。→ `App.go` 改为"旧屏退场（可被新导航立即取消）→ 新屏 render → 入场交错"；BARE 屏（学习/结算/EXTRA）转场使用不同方向（学习页从下方轻推入）。
3. **Overlay 状态机**：`Hidden → Showing → Visible → Hiding`，Show/Hide 有独立时长与 Easing，点击外部关闭。→ `App.sheet` 用状态机 + WAAPI，关闭动画未完成时允许重新打开（反向播放而非排队定时器）。
4. **OsuButton 状态**：Hover 双层淡入（快速提亮 + 长尾回落）、Click 闪光、Disabled 变色；按下/释放有独立曲线（弹性回弹）。→ 事件委托 `pointerdown/up/cancel` 维护 `.is-pressed`，`click` 只负责业务；禁用时 `aria-disabled` + 无按压；焦点态 `:focus-visible`。
5. **SampleChannel 生命周期**：播放实例有 `Playing / Played / Stop / IsAlive`，组件销毁时停止；UI 音效由 `HoverClickSounds` 统一挂载，避免各处散落。→ `Audio` 增加：每类音效最短触发间隔、全局并发上限、按 `sfx.combo/result` 分组开关、页面切换时停止短音；语音仍走 `speechSynthesis.cancel()`。
6. **RollingCounter / ComboCounter**：数值变化不是直接换文本，而是逐位滚动 + 缩放；Combo 颜色/字号随数值层级变化。→ `Motion.rollNumber(node, to, opts)`：把数字拆成位，旧位向上滑出、新位从下滑入；Combo 在 2/5/10/20 处换 tier，并在每次正确时做弹性缩放（放大→回弹）。
7. **成绩分阶段揭晓**：评级字母 → 完成率计数 → 统计行 → 操作按钮，按优先级依次出现。→ `Motion.reveal(root, steps)`：每一步可配置延迟、时长、缓动、音效回调；任意点击可 `skip()` 到终态（不阻塞）。
8. **不适合直接迁移的部分**：C# 的每帧 `Update` 轮询、`Drawable` 树、依赖注入、`Transformable` 的成员级 transform 绑定。本项目用离散 DOM + WAAPI 足够，强行模拟会带来无意义的帧循环与复杂度。

## 4. 目标模块设计

### 4.1 `js/motion.js`（新增，唯一动画入口）

```
W.Motion = {
  reduced(),                       // settings.animation === 'reduced' || prefers-reduced-motion
  duration(ms),                    // reduced 时压缩到 1ms（保留终态）
  scope(el),                       // 创建作用域：取消该屏所有动画/定时
  play(el, keyframes, opts),       // 单段 WAAPI，返回 {finished, cancel}
  sequence(scope).to(...).wait(ms).call(fn).play(),
  after(ms, fn),                   // 作用域内可取消的延时（替代散落 setTimeout）
  pressable(root),                 // 事件委托：按钮按压/释放
  countTo(node, from, to, opts),   // 数值滚动（结算百分比）
  rollNumber(node, to, opts),      // 逐位滚动（Combo）
  pageOut(el), pageIn(el),         // 页面转场
  reveal(root, steps)              // 结算分阶段，支持 skip
}
```

实现约束：
- 只用 `transform / opacity / filter`；`filter: blur()` 仅用于短时退场，默认关闭以保护低端机。
- 每条动画持有 `AbortController` 等价令牌；`scope.cancel()` 立即 `cancel()` 所有 WAAPI 并清空 `after` 定时器。
- 统一缓动常量：`OUT_QUINT = cubic-bezier(.22,1,.36,1)`、`OUT_BACK = cubic-bezier(.2,1.35,.32,1)`、`IN_QUAD`；禁止 `linear` 用于交互动画（进度条流光除外）。
- `prefers-reduced-motion` 或设置精简时：转场时长 0，Combo 不做位移，仅换色/换字；结算直接显示终态。

### 4.2 输入状态机（全局委托）

- `pointerdown`：记录 `pointerId`，加 `.is-pressed`，`setPointerCapture` 可选；阻止 300ms 后的重复 click 由业务锁负责。
- `pointerup / pointercancel / pointerleave`：移除按压态；释放使用 `OUT_BACK` 220ms。
- `disabled` / `aria-disabled`：不进入按压态，不播放点击音。
- 键盘：`Enter/Space` 触发与 click 相同路径；`:focus-visible` 有独立光环。
- 快速连点：导航与学习页各有业务锁；`Motion` 不做全局去抖，避免误伤连续答题。

### 4.3 音频管理

- `play(name, arg)` 前查表：`minGap`（tap 60ms、combo 45ms、wrong 120ms、settle 800ms、fullCombo 1000ms）。
- 全局 `voices` 计数，超过 8 个活跃振荡器时按优先级丢弃 `tap/combo`，保留 `wrong/fullCombo/settle`。
- `sfx.combo === false` 时跳过 `combo`；`sfx.result === false` 时跳过 `settle/fullCombo/achievement/extra`；`haptic` 已由设置控制。
- 所有音效经过 `master` 总线；master 音量继续由设置控制。

### 4.4 Combo 与结算

- Combo：`rollNumber` 逐位滚动 + `scale(1.28 → 1)` 弹性 + tier 颜色；连击 ≥ 10 时叠加轻微外发光；断连时 `translateX` 三段衰减（320ms）。
- 结算：`reveal` 步骤 = 光线/背景 → 评级字母（弹性放大 + 粒子 + `settle`）→ 百分比 countTo（与数字同步的 tick 音可选）→ 统计行（40ms 交错）→ 操作区。点击任意空白 `skip()`。
- EXTRA：进入时 `extra` 音效 + 金色 tier；结算 101% 时 `achievement` + rainbow 粒子。

### 4.5 转场与清理

- `App.go` 增加 `_gen` 令牌与 `_leaving` 元素；新导航到来时立即完成旧退场（`finish()`），不排队。
- 每个 screen 的 `render` 返回值作为清理函数；未返回时 `Motion.scope(el)` 在切屏时统一取消。
- `sheet` 状态机与 `App.confirm` 的取消/确认顺序保持现状（取消左、确认右）。

## 5. 分阶段实施计划

| 阶段 | 内容 | 涉及文件 |
|---|---|---|
| P0 调查 | 本报告 + osu 源码研究 | `docs/*.md` |
| P1 内核 | `motion.js`（作用域/序列/缓动/数字滚动/reveal）；`index.html` + `sw.js` 接入 | 新增 `js/motion.js`；`index.html`；`sw.js` |
| P2 外壳 | `App.go` 交叉转场与转场锁；`sheet` 状态机；全局按压委托；导航反馈 | `js/app.js`、`css/v3.css`、`css/base.css` |
| P3 音频 | 节流/并发预算/分组开关；与动画事件同步 | `js/audio.js`、`js/screens-study.js` |
| P4 学习页 | 换题序列可取消；Combo 滚动与断连；答题反馈时序；离开清理 | `js/screens-study.js`、`css/v3-study.css` |
| P5 结算 | 评级分阶段揭晓、跳过、音效同步；EXTRA 金色流程 | `js/screens-study.js`、`css/v3-result.css` |
| P6 验收 | 按第 6 节矩阵实测并记录 | 浏览器测试记录 |

## 6. 测试矩阵（第四阶段执行）

1. 连续快速点击导航 10 次，最终页面正确、无残影、无 console 错误。
2. 页面退场未完成时切换另一页，旧动画立即终止。
3. 学习页连续答题 30 题，动画不阻塞下一题，Combo 数字与音阶同步。
4. 答错后立即下一题，Combo 归零且不残留旧动画。
5. 结算页播放中点击空白，直接显示终态且只播一次结算音。
6. EXTRA 进入/退出、101% 评级、返回结算不重复结算。
7. 设置"精简动效"与系统 `prefers-reduced-motion` 下无长动画。
8. 后台标签页切回，粒子与定时器不堆积。
9. `sfx.combo=false` / `sfx.result=false` 时不播放对应音效。
10. 360×640 小屏无裁切、导航不遮挡、弹层可滚动。

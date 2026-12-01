# 动效系统 MOTION SYSTEM

> 版本：V2.0（2026-11-22 全站动态交互与空间表现力升级）｜关联：`css/tapin-tokens.css`、`app/src/presentation/styles/ds.css`（V2 段）、`app/src/presentation/motion/runtime.ts`、`app/src/presentation/components/decor/GeometricLayer.tsx`
> 原则：动画服务于状态理解、交互反馈与空间关系；可取消、可降级、不阻塞答题。

## 0. 全站动态层级（V2）

| 层级 | 承载 | 运动职责 |
|---|---|---|
| L0 环境层 | `.t-geo` / `.t-geo__piece` | 几何碎片缓慢漂浮（`--t-dur-ambient` 18s 交替）；精确指针下随指针视差（±12 / ±8px，rAF 阻尼） |
| L1 结构层 | `.t-transition` / `.t-page-view` | 页面方向、层级与退出→进入顺序（C-76 单层状态机） |
| L2 内容层 | `.t-page__head`、`.t-page__body > *` | 页头 `t-head-in`（`--t-dur-3`）；内容块 `t-rise-in`（`--t-dur-4`），第 2–6 块按 45/90/135/180/225ms 错时 |
| L3 组件反馈层 | 按钮、行、卡片、选项、Toast、抽屉、Heads-up | 悬停 / 按压 / 判定 / 生长 / 退出，全部由 DOM 数据状态驱动 |

- 层级越深，进入越晚、位移越小；装饰层永不超过内容层对比度。
- 页面 `data-motion='none'` 时关闭 L2 编排（结算页保留自身阶段动画），L0/L3 不受影响。
- 禁止整页统一淡入代替分层编排；禁止所有交互共用同一条动画。

## 0.1 交互状态矩阵（L3）

| 状态 | 表现 | 时长 / 曲线 |
|---|---|---|
| 悬停 | 按钮/行/卡片 `translate: 0 -1px/-2px`；chip、notif-opt 描边转 `--t-brand-soft`；导航 mark `scale(1.14)` | `--t-dur-2` / out |
| 按压 | `translate: 0`（回落）+ 既有 scale；行底色转 `--t-surface-2` | `--t-dur-1` / out |
| 选中/切换 | 导航 mark `t-nav-pop`（scale .84→1）；语言、开关沿用状态过渡 | `--t-dur-3` / pop |
| 加载/完成/错误/禁用 | 不新增动画，保持既有 Button loading、Toast tone、禁用态 | Token 内 |
| 判定正确 | 选项 `t-opt-correct` 脉冲 + 绿描边 | `--t-dur-3` / pop |
| 判定错误 | 选项 `t-opt-wrong` 抖动（≤4px）+ 红描边 | `--t-dur-3` / out |
| 反馈面板 | `.feedback` / `.quiz__hint` `t-feedback-in` | `--t-dur-3` / out |
| 统计生长 | `rate-row__fill` scaleX、`bar-chart__bar` scaleY，前 4/6 项错时 | `--t-dur-4` / out |

仅 hover 精确指针（`hover:hover` + `pointer:fine`）启用位移悬停；触摸端只保留按压反馈。

## 0.2 空间连续性（换题与二级页）

- 换题：`SessionRunner` 以 `stageSeq` 作为 `<WordStage>` 的 key，每题重新挂载 `.quiz-stage > .quiz__card` 播 `t-quiz-card-in`，选项逐项 `t-rise-in`；上一题状态不残留。
- 二级页：返回沿用 C-76 反向方向；目标页重新执行 L2 编排，列表滚动位置与数据由页面自身状态恢复，不用动画伪造。
- 弹层：Sheet 既有 `phase` 状态机；Toast 关闭时保留内容播退出动画后再卸载，禁止瞬间消失。

## 0.3 退出保留与清理（usePresence）

- `usePresence(visible, exitMs)` 返回 `{ present, closing }`：可见时保留；隐藏时先进入 `closing`，`exitMs` 后卸载；计时器在依赖变化与卸载时清理；减弱动效时 `exitMs = 0`。
- Toast：`data-state='closing'` → `t-toast-out`；关闭后 DOM 中不得残留空壳。（模拟通知浮卡 HeadsUp 已随通知重构移除，通知只走系统通知通道。）
- 环境层：`GeometricLayer` 只注册一次指针监听与 rAF，卸载时移除并取消；减弱动效下不注册视差。
- 动画由 `data-phase` / `data-motion` / `data-state` / `data-closing` 驱动，React 状态提交先于 CSS 播放，避免“状态已变、动画未跟”。

## 0.4 冲突与中断规则（V2）

1. 内容入场使用 `animation-fill-mode: backwards`，动画结束不锁定元素，不覆盖结算页阶段 transition。
2. 动画只使用独立 `translate` / `scale` / `opacity` 属性，不与既有 `transform` 过渡争用同一控制通道。
3. 同一元素同一时刻只允许一条入场/退出动画；状态翻转时由新规则直接接管。
4. 快速切页：转场进行中再次导航，由 `pendingRef` 与阶段守卫接管，旧计时与 rAF 全部清理。
5. 几何漂浮是唯一允许的 `infinite` 动画，仅作用于 `pointer-events:none` 装饰层。

## 1. 时长与缓动

| Token | 值 | 用途 |
|---|---|---|
| `--t-dur-1` | 90ms | 按压、微反馈 |
| `--t-dur-2` | 160ms | 悬停、选项高亮 |
| `--t-dur-3` | 240ms | 局部反馈、内容切换 |
| `--t-dur-4` | 360ms | 面板/页面转场 |
| `--t-dur-5` | 520ms | 评级揭晓 |
| `--t-dur-6` | 760ms | 大型反馈/结算 |
| `--t-dur-ambient` | 18s | 装饰性环境漂浮（仅几何层） |

| Token | 曲线 | 用途 |
|---|---|---|
| `--t-ease-out` | `cubic-bezier(.22,.61,.36,1)` | 进入、展开 |
| `--t-ease-in` | `cubic-bezier(.55,.06,.68,.19)` | 退出、收起 |
| `--t-ease-pop` | `cubic-bezier(.16,1.12,.36,1)` | 弹入、Combo |
| `--t-ease-rank` | `cubic-bezier(.12,.9,.2,1)` | 评级揭晓 |

禁止 `transition: all`、自造 300ms/500ms 等阶梯外时长。

## 2. 场景映射

| 场景 | 时长 | 曲线 | 表现 |
|---|---|---|---|
| 页面进入 | `--t-dur-4` | out | 淡入 + 轻位移（≤12px） |
| 页面退出 | `--t-dur-3` | in | 淡出 + 反向轻位移 |
| Tab 切换 | `--t-dur-4` | out | 左右/上下方向由 `DIR` 决定 |
| 按钮按压 | `--t-dur-1` | out | scale .97 |
| 选项高亮 | `--t-dur-2` | out | 背景/描边 |
| 答题正确 | `--t-dur-3` | pop | 上浮 + 绿描边 + 音效 |
| 答题错误 | `--t-dur-3` | out | 轻震（≤4px）+ 红描边 |
| Combo 增长 | `--t-dur-3` | pop | 数字缩放，不改布局 |
| 反馈面板 | `--t-dur-3` | out | 高度/透明度展开 |
| 抽屉/弹层 | `--t-dur-4` | out/in | 自下滑入/收起 |
| 评级揭晓 | `--t-dur-5/6` | rank | 数字滚动 + 评级弹入 |
| Toast | `--t-dur-3` | out | 淡入，停留后淡出 |

**页面转场实现契约（C-76）：** 采用单层顺序转场 `active → exit → enter-start → enter → active`。旧页先按 `--t-dur-3` / in 完整淡出并卸载，新页再以既定起点（与 `t-page-in*` 关键帧一致）经 `--t-dur-4` / out 淡入；任意时刻 DOM 中只允许存在一层 `.t-page-view`，禁止新旧双层交叉淡化，也禁止以取消动画的方式消除重影。转场中断时由 CSS transition 从当前透明度接管，不重启关键帧。

## 3. 生命周期与清理

1. 页面转场由阶段状态机驱动：退出计时结束后才切换页面内容，待进入页面保存在 ref，不得把 `children` 放入副作用依赖，避免父级重渲染清掉计时导致旧页滞留。
2. 使用 Web Animations API 时保存 handle，页面卸载 `cancel()`。
3. 定时器与 `requestAnimationFrame` 必须保存并在卸载/新转场开始时清理。
4. 音频与动画解耦：动画结束不依赖音效结束，音效失败不影响动画。
5. 同一元素不得同时被两套动画控制；新动画先取消旧 handle。

## 4. 减弱动效

- 支持 `prefers-reduced-motion: reduce` 与页面 `data-anim` 降级。
- V2 覆盖有两套并列规则（`@media (prefers-reduced-motion: reduce)` 与 `html[data-motion='reduced']`），位于 `ds.css` V2 段末尾，最后生效：所有新增入场/退出/判定动画 `animation: none`、`transition: none`，交互组件 `translate: none`，`.t-geo` `transform: none`。
- 减弱时：取消位移、缩放、粒子爆发、循环漂移；保留 ≤160ms 的透明度变化。
- 页面转场在减弱模式下直接切换（`html[data-motion='reduced']` 同时禁用 animation 与 transition），不播放位移。
- `usePresence` 在减弱模式下退出延时为 0；`GeometricLayer` 不注册指针视差。
- 结算直接显示终值；学习反馈仅颜色变化。
- 不得因减弱动效隐藏必要状态信息。

## 5. 性能约束

- 只动画 `translate` / `scale` / `opacity`；避免动画 `width/height/top/left`（进度条用 `scaleX/scaleY` 生长）。
- 长列表不做逐项瀑布；一次只动画可视区域（内容层最多前 6 块、统计前 4/6 项错时）。
- 碎片/粒子层 `pointer-events:none`，数量受控；仅该层允许 `infinite` 与 `will-change: transform`。
- 快速切页不堆积动画；20 次连续切页不得卡死或内存增长。

## 6. 固定与可变

**固定：** 时长/缓动 Token、场景语义、减弱动效规则、清理要求。

**可变：** 位移距离、粒子数量、局部错峰（不改变时长档位与语义）。

## 7. 验收清单

- [x] 所有动画使用 Token（V2 新增仅引用 `--t-dur-*` / `--t-ease-*`）
- [x] 切页后旧动画不污染新页面（17/17 E2E，含快速连续切换）
- [x] 答题响应不被动画阻塞（连续答题用例 3 题真实作答通过）
- [x] 减弱动效生效（动画 none / transition 0s / 视差关闭）
- [x] 无布局抖动/闪烁（入场 backwards + 独立 translate/scale）
- [x] 无未清理定时器（转场、usePresence、几何 rAF 均在卸载时清理）

## 8. 问题清单与修复状态（V2）

| 问题 | 根因 | 修复 | 状态 |
|---|---|---|---|
| 淡入淡出重影 | 双层页面交叉淡化（前轮已修）+ 内容层与转场同时位移 | C-76 单层顺序转场；L2 只对已挂载层编排 | 已修复并验证 |
| 动画重复播放 | 无状态守卫，重渲染重新触发 | 动画仅由挂载 / `data-*` 翻转触发一次；几何除外 | 已修复并验证 |
| 元素残留 | Toast/Heads-up 到点直接置空 | `usePresence` 退出保留后卸载 | 已修复并验证 |
| 快速切页冲突 | 旧计时未清理、目标页抢播 | `pendingRef` 目标校验 + 阶段守卫 + 统一清理 | 已修复并验证 |
| 卸载后动画未清理 | 指针监听 / rAF / 定时器散落 | 组件 cleanup 统一移除与取消 | 已修复并验证 |
| React 状态与动画不同步 | JS 直接改样式 | 动画由 `data-phase` / `data-motion` / `data-state` / `data-closing` 驱动 | 已修复并验证 |
| 动画后布局跳变 | 动画 width/height 或 fill 锁定 | `scaleX/scaleY` + `backwards`，结束不锁布局 | 已修复并验证 |
| 页面大面积静态模板 | 仅页面容器有转场 | 全站 L2 编排 + L3 状态反馈 + 环境漂浮 | 已修复并验证 |

## 9. 全站覆盖范围（V2）

主界面、背单词、单词释义（WordDetail 复用骨架）、AI 情景训练、辞书与词库详情、通知中心与抽屉、学习结算（保留自身阶段动画）、个人中心、统计、设置、个人词库及全部二级页共用同一套 L1/L2/L3 + L0 环境层；组件级动效挂在公共类上（`.t-btn/.btn/.t-row/.lib-card/.notif-card/.quiz__options .option` 等），新页面无需单独实现即可继承，特殊页面只允许通过 `motion='none'` 关闭 L2，不得自造动画。

## 10. 验证记录（V2）

- `npx tsc --noEmit -p tsconfig.json`：0 错误。
- `npx vitest run`：48 文件 / 308 用例通过。
- `npm run build`：成功（CSS 115.23 kB / gzip 16.76 kB，JS 617.06 kB / gzip 202.19 kB）。
- `npx playwright test`：**17/17 通过**（既有 11 项转场与业务流程 + 新增 `e2e/motion.spec.ts` 6 项）。
- 新增 E2E 覆盖：① 桌面端分层入场、错时、几何漂浮与视差、导航 mark、卡片悬停；② 动画中途 50ms 连续切换 3 个 tab，单层且重新编排；③ 二级页进入与返回重新入场；④ 连续答题换题、选项判定、反馈面板；⑤ 通知抽屉与 Toast 反复开合无残留；⑥ 减弱动效全部关闭。

## 11. 变更记录

| 版本 | 日期 | 内容 |
|---|---|---|
| V1.0 | 2026-11-21 | 初始动效系统 |
| V1.1 | 2026-11-22 | 页面转场改为单层顺序转场（exit → 卸载旧页 → enter），明确禁止双层交叉淡化与删除动画；补充减弱动效下 transition 同步禁用 |
| V2.0 | 2026-11-22 | 全站动态交互升级：L0–L3 分层、内容错时编排、几何漂浮与视差、交互状态矩阵、换题与判定反馈、统计生长、`usePresence` 退出保留、双套减弱动效覆盖、问题清单与 17 项 E2E 验证 |

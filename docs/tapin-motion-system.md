# TAPIN Motion System · 实现说明

> 实现文件：`js/motion.js`（系统级转场、按压、揭晓、数字滚动）、`js/app.js`（路由方向表与调用顺序）、`css/motion.css`（快照层、降级）。设计依据见 `docs/osu-lazer-ui-research.md` 第 7 节。

## 1 目标与边界

- 统一管理页面进入/退出、几何碎片运动、主体运动、按钮按压、正误反馈、Combo、进度、评级揭晓、弹层、通知学习反馈。
- **动画只改 `transform / opacity / filter`**，不写业务状态；学习记录由业务层在动画开始前落盘。
- 单次转场只有一个有效任务；快速连续切页时旧任务整体作废。

## 2 缓动表

| 名称 | 曲线 | 用途 |
|---|---|---|
| `out` | `cubic-bezier(0.22,1,0.36,1)` | 通用减速 |
| `outQuint` | `cubic-bezier(0.23,1,0.32,1)` | 入场主体、碎片 |
| `outQuad` | `cubic-bezier(0.25,0.46,0.45,0.94)` | 视差回位、背景让位 |
| `outBack` | `cubic-bezier(0.34,1.56,0.64,1)` | 按钮释放回弹 |
| `inQuad` / `inCubic` | 加速曲线 | 页面退出、背景退场 |
| `inOutQuint` | `cubic-bezier(0.86,0,0.07,1)` | 大块位移 |
| `rank` | `cubic-bezier(0.16,1.32,0.3,1)` | 评级弹性进入 |
| `combo` | `cubic-bezier(0.2,1.8,0.42,1)` | Combo 数字跃动 |

全站不存在统一 `linear`；唯一例外是结算彩虹文字循环（装饰性色相流动，与位移无关）。

## 3 路由方向语义

`js/app.js` 的 `DIR` 表：

| 页面 | 方向 |
|---|---|
| home / profile | `tab`（轻微上浮 + 0.985 缩放） |
| dict / dict-detail / settings / stats / ai | `forward`（横向推进） |
| plan / review / study / extra / result | `up`（自下而上推进） |
| 返回 | `back`（反向横向） |
| 同页重渲染 | `swap`（仅缩放 0.97 淡入，不位移） |

方向向量在 `DIR_VEC` 中定义位移量与目标透明度，页面不再各自写入场动画。

## 4 转场六步秩序

`App.go()` 的执行顺序：

1. `Motion.beginNav()` 生成新令牌，取消旧快照与旧碎片动画。
2. 旧屏 `pageOut()`：克隆为 `.screen-ghost` 快照（去掉 id、暂停内部 CSS 动画），整体 230ms 淡出；其中前景碎片按 `depth` 以 `inCubic` 反向退出（近景更快、更远），内容主体以 `inQuad` 反向位移 0.24 系数。
3. 旧屏 `Geo.unmount()`，释放视差监听。
4. 新屏 `render()`，`Geo.attach()` 挂载碎片，`is-active` 切换。
5. `enterPage()`：碎片按 `depth` 分层错位进入（主色块 2.1 系数先立住，小碎片后到），内容延迟 110ms 起每项 +26ms 依次落位。
6. 入场结束后恢复每个碎片的设计透明度，移除 `is-entering`。

「页面向下推进（up）」时碎片从下方进入、「横向推进（forward）」时从右侧进入，退场方向与进入方向相反，形成方向连续性。

## 5 交互反馈

| 场景 | 实现 |
|---|---|
| 按钮按下 | `bindPress` 加 `is-pressed`，WAAPI `scale` 90ms `outQuad` 压到 0.96 |
| 按钮释放 | 240ms `outBack` 回弹到 1；`pointercancel/leave/blur` 一律复位 |
| 按钮禁用/加载 | `.btn:disabled`、`.btn.is-loading` 视觉态由 CSS 提供，不参与按压动画 |
| 正确 | 选项正确态 + 短促缩放回弹 + 背景 `geoNudge('right')` + Combo 增长 + 进度推进 + 音效，随后进入释义 |
| 错误 | 选项左右位移 3 帧（`translateX` 序列）+ 错误描边 + Combo 清零 + 低沉音效，不闪屏不震动 |
| Combo | 读取 `ui.combo` 真实值；数字用 `EASE.combo` 缩放跃动，音效与数字同一帧触发 |
| 揭晓 | `reveal(node, delay)` 统一控制：整数延迟表达绝对时间轴，禁止嵌套 `setTimeout` |
| 数字滚动 | `countTo(el, to, 520)` rAF + `tabular-nums` |
| 背景方向反馈 | `geoNudge(root, kind)`：最近主碎片沿判定方向让位 14px 再回位 |

## 6 稳定性机制

- **任务令牌**：`navToken = {id, alive}`；所有延迟回调与动画回调在执行前校验 `current(token)`，过期任务静默丢弃。
- **快照清理**：`beginNav` 立即移除旧 `.screen-ghost` 及其动画，防止残影叠层。
- **动画取消**：`Scope.cancel()` 统一清空定时器与动画；页面 `cleanup` 负责移除监听。
- **延迟不驱动业务**：答题记录在点击时同步落盘，动画结束只负责视觉呈现。
- **后台恢复**：`App` 在 `pagehide` / `visibilitychange` 时 `Store.flush()`，避免动画中切后台导致丢数据。
- **降级**：`prefers-reduced-motion` 或设置「减少动画」时所有时长降为 1ms/0ms，仅保留状态切换。

## 7 已验证证据

| 验证项 | 结果 |
|---|---|
| 首页 10 碎片入场后保留设计透明度 | PASS（computed opacity 与 inline 一致） |
| 首页→词书→首页→学习 连续切页残留快照 | PASS（`.screen-ghost` 数量 0） |
| 学习页四选项 + 5 碎片 | PASS |
| 结算揭晓顺序（评级→FC→数据→判定） | PASS（10 题真实结算，判定统计合计 10） |
| 通知状态条与「我的」页一致 | PASS（时段外 09:00 恢复） |
| console 错误 | 全流程 0 error |

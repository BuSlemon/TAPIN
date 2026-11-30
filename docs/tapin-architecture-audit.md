# TAPIN 架构审计报告（阶段一，只读）

审计时间：2026-11-20
审计范围：`index.html`、`css/`、`js/`、`data/`、`sw.js`、`manifest.webmanifest`、`android/`、`docs/`
审计性质：只读。除本文档外，本阶段未改动任何业务代码。

## 1. 技术栈与依赖

| 项 | 现状 | 判断 |
|---|---|---|
| 运行形态 | 纯静态 PWA，无构建步骤，无包管理器 | 可保留 |
| 框架 | 原生 DOM + `window.WF` 命名空间 | 可保留 |
| CSS | 单文件 `css/wf.css`（2012 行）+ `css/motion.css` | 可保留，需扩展几何系统 |
| 动画 | WAAPI（`element.animate`）+ CSS keyframes | 需重写调度层 |
| 音效 | `js/audio.js`，WebAudio 合成 + `speechSynthesis` | 可保留 |
| 数据 | `localStorage` 单键 JSON，`js/store.js` | 可保留，需加固写入 |
| 离线 | `sw.js` 缓存壳 | 需补系统通知事件 |
| 原生壳 | `android/` Kotlin 工程（WorkManager + 通知） | 未参与 Web 交付，不作为本轮依据 |
| 外部依赖 | 0 | 符合静态部署约束 |

结论：技术栈轻量且稳定，不存在必须推倒重来的框架性缺陷；真正的问题集中在**运动调度、几何渲染和页面级状态耦合**。

## 2. 页面路由与生命周期

- `js/app.js` 的 `App.go(name, params, opts)` 是唯一入口，维护 `App.stack`（上限 24）。
- 页面由 `W.Screens[name].render(el, params)` 同步重渲染，返回清理函数。
- `viewport--bare` 控制学习/结算页隐藏底部导航。
- 当前切页只做 `screen.is-active` 的 240ms 淡入（`wfFadeUp`），**没有方向、没有退场、没有转场任务 ID**。
- `App.back()` 只回退栈，不区分前进方向。
- 风险：`App.go` 在动画进行中被再次调用时没有取消机制；旧页面立即 `display:none`，退场快照缺失。

## 3. 组件结构

页面级组件集中在 `js/screens-*.js`，无组件树。首页 `renderHome`、学习页 `renderStudy`、结算 `renderResult` 均为大段模板字符串拼接。

优点：部署简单、首屏快。缺点：几何构图与业务结构耦合在字符串里，样式只能靠新增类覆盖；新增碎片图层会污染模板。

结论：保留页面级渲染，但把**几何图层与动效**抽成独立模块（`Geo`、`Motion`），页面只声明“需要哪种构图”。

## 4. 状态管理

- 业务状态：`Store.db()` 单例，`progress/plans/sessions/settlements/events/settings/grammar`。
- 页面临时状态：闭包变量（如 `bindStudy` 的 `ui`）。
- 动画状态：目前散落在各页面的 `setTimeout` / `element.animate` / `Motion.wait`，无统一取消。
- 问题：动画与业务记录之间没有硬边界；快速连点时依赖 `locked` 布尔值，缺少“过期回调丢弃”。
- 结论：业务状态保留；新增 `Motion` 任务作用域，页面卸载自动取消，动画不得写业务数据。

## 5. 动画实现与性能

现状：
- `js/motion.js` 提供 `play/countTo/reveal/scope/pageOut`，基于 WAAPI；`pageOut` 先克隆当前屏幕做快照，再触发切页。
- CSS 另有 15+ 组 keyframes（首页弹幕、迷彩块、评级等）。
- 没有统一缓动表，页面各自写 `ease-out` / `cubic-bezier`。
- 没有统一的“按压/释放”状态机；部分按钮仅 `:active` 位移。

问题：
1. 页面转场与页面内容动画互不知晓，容易叠加。
2. 快照节点在动画结束后才移除，若连续切页会残留多层。
3. 动画时长/缓动不可全局调节，`prefers-reduced-motion` 只覆盖部分路径。
4. 没有任务优先级，结算入场会被页面淡入抢跑。

结论：必须重写 Motion 层，保留现有 API 名称以降低调用方迁移成本，并新增方向转场与几何编排。

## 6. 学习业务与 UI 耦合

- `recordAnswer` 负责判分、SRS、Combo、事件写入；`settleFormal` 负责结算。
- 释义界面（`showFeedback`）当前同时承担：判定着色、词条信息、例句、继续入口。
- **违规点**：`onBlankClick` 允许点击空白 `goNext()`；Enter/Space 也直接 `goNext()`。与本轮“下一步按钮是唯一前进入口”冲突。
- 释义缺少“本句语法”区，未复用 `GrammarJa`。
- 结算判定中 `GOOD` 目前恒为 0，不是真实统计。
- 结论：改写释义交互层与结算判定，不动 SRS 核心。

## 7. 通知调度与后台能力

现状（`js/notify.js`）：
- 页面内 `setInterval(tick, 15000)`；仅在页面存活时运行。
- 系统通知使用 `new Notification(...)`，未走 Service Worker。
- 无 `notificationclick` / `notificationclose` / action 处理。
- 间隔为单一数值输入，无 30/60/90 预设；无“下次触发时间”展示。
- 已有：候选词排序、免打扰、时段、暂停、通知学习独立记录、不篡改正式掌握。

平台事实（Web）：
- 页面关闭后 JS 定时器不存在；`periodicSync` 仅部分 Chromium 且受系统节流。
- 系统通知必须由用户手势触发权限；通过 SW `showNotification` 才能获得点击回传。
- Web Notification 最多 2 个 action 按钮，无法渲染自定义答题卡。

结论：用 SW `showNotification` 实现**真实系统通知**，点击回到应用内快速学习；后台定时明确标注平台限制，不用应用内弹窗冒充。原生 Android 壳可作为后续增强，不纳入 Web 验收。

## 8. 数据存储与迁移

- `SCHEMA = 1`，`migrate()` 已为 `grammar` 做增量补齐。
- `save()` 默认 120ms 防抖；实测答题后立即刷新会丢失最后一次写入（仅内存中已更新）。
- `exportData/importData` 存在，可用于迁移备份。
- 结论：保留结构，新增 `flush()` 与生命周期强制落盘；本轮无破坏性字段变更，不需要数据迁移脚本。

## 9. 视觉系统现状

- 色板仍为旧紫色 `#6c4ce0` 体系，与本轮指定色板（`#7956E8 / #4F35A8 / #B9A5FF / #F29AD9 / #8ED9F6 / #8FE8E4 / #FFE0A1`）不一致。
- 背景仅 8 个折纸色块（`.wf-bg`），页面主体仍是圆角/斜切卡片，几何碎片未贯穿按钮、选项、弹窗、结算。
- 无单一纯色碎片图层、无视差、无碎片转场编排。
- 首页已有：五方块、进度内嵌、弹幕海、sticky 齿轮；禁止回归项（圆球、语言切换、英文副标题）已清除。
- 结论：新增几何设计 Token 与 `Geo` 渲染模块，统一替换背景/分区/入口/弹窗/结算构图。

## 10. 架构与目标体验的匹配度

| 目标能力 | 现有架构支撑度 | 结论 |
|---|---|---|
| 几何碎片贯穿全站 | 低（仅背景） | 新增 Geo 层 |
| osu! 式方向转场/可取消 | 低 | 重写 Motion |
| 释义手动切题 | 中（结构在，入口违规） | 局部重写 |
| 真实结算判定 | 中（记录齐全） | 修正计算 |
| 通知栏真实系统通知 | 低（页面内 Notification） | 增加 SW 通道 |
| 数据安全 | 中（防抖丢写） | 增加 flush |
| 品牌 TAPIN | 低（全站 WordFlow） | 文案级替换，保留存储键 |

## 11. 审计结论

不存在需要“整体重建”的根本性缺陷：数据模型、题目生成、SRS、评级、音效、通知候选逻辑均可复用。需要重写的是三个横切层：

1. 几何渲染层（新增）。
2. Motion 调度层（重写）。
3. 学习页释义交互与结算呈现（页面级重写）。

该结论对应《重构决策报告》中的“核心模块重写”方案，不需要数据迁移，也不需要并行维护两套架构。

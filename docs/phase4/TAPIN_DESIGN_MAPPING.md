# TAPIN 设计映射（C4.2）

> 性质：阶段 4 追加规范 §9「TAPIN_DESIGN_MAPPING」交付物。
> 日期：2026-11-21
> 输入：[OSU_FRONTEND_ANALYSIS.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/OSU_FRONTEND_ANALYSIS.md)、[OSU_SOURCE_CODE_MAP.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/OSU_SOURCE_CODE_MAP.md)、[OSU_INTERACTION_SPEC.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/OSU_INTERACTION_SPEC.md)、[OSU_MOTION_SPEC.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/OSU_MOTION_SPEC.md)、[VOCAB_LEARNING_PRODUCT_RESEARCH.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/VOCAB_LEARNING_PRODUCT_RESEARCH.md)、[PHASE_MAPPING.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/PHASE_MAPPING.md)
> 输出：[TAPIN_VISUAL_SPEC.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/TAPIN_VISUAL_SPEC.md)、[TAPIN_COMPONENT_CONTRACT.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/TAPIN_COMPONENT_CONTRACT.md)、[TAPIN_INTERACTION_SPEC.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/TAPIN_INTERACTION_SPEC.md)、[TAPIN_MOTION_SPEC.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/TAPIN_MOTION_SPEC.md)、[TAPIN_PAGE_MAP.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/TAPIN_PAGE_MAP.md)
> 本文件只回答一件事：**osu! 的哪个机制可以被 TAPIN 借用，怎么借，哪些坚决不借。**

---

## 1. 三条参考系的职责（不可颠倒）

| 参考系 | 决定 | 不决定 |
|---|---|---|
| osu! lazer | 表现层机制：页面组织、列表管线、选择模型、覆盖层、动效编排、输入处理 | 产品功能、学习流程、业务规则 |
| 真实词汇学习软件 | 产品功能与信息结构：词条、释义、例句、复习、计划、统计 | 视觉风格、动画参数 |
| TAPIN 原计划与既有代码 | 必须保留的功能、优先级、领域契约、数据字段 | 是否采用某种前端机制 |

裁决顺序：**原计划 > 产品功能 > osu! 机制**。任何 osu! 机制与既有业务冲突时，机制让步。

---

## 2. 映射总表

证据等级沿用 [OSU_SOURCE_CODE_MAP.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/OSU_SOURCE_CODE_MAP.md)：A 资料直接证明 / B 客户端观察（本轮 0 条）/ C 源码直接证明 / D 多证据推断 / E 未验证。

| # | osu! 机制 | 证据 | TAPIN 决策 | TAPIN 落点 |
|---|---|---|---|---|
| M-01 | `ScreenStack` 只管加载/挂起/过期，转场由页面自写 | C（`ScreenStack.cs`、`SongSelect.cs` L679/L707） | **改造**：路由与转场分离；Router 负责生命周期，`PageTransition` 负责动画 | `app/src/presentation/motion`、`app/src/app/router` |
| M-02 | 筛选管线 Matching → Sorting → Grouping，共享同一 `Criteria` | C（`BeatmapCarousel.cs` L105-107） | **采用**：列表一律走同一管线，禁止页面各写过滤 | `hooks/useListPipeline` |
| M-03 | 键盘选择与指针选择双状态；返回时 `VisuallyFocusSelected` | C（`BeatmapCarousel.cs` L476-479、L764） | **采用**：键盘焦点与已选项分离，滚动不抢选 | `hooks/useListSelection` |
| M-04 | 双击 250ms 抑制第二次单击；拖拽 10px 阻断 click | C（Interactions 规范） | **采用**：全局指针意图判定，答题选项同样受保护 | `hooks/usePointerIntent` |
| M-05 | 覆盖层是显式状态机，隐藏时关闭输入传播 | C（`OverlayContainer`） | **采用**：`OverlayHost` 管理 open/closing/closed，背景 `inert` | `components/overlays/OverlayHost` |
| M-06 | 通知侧栏 320px、600ms 过渡；通知本体 200ms 进 / 600ms 出 | C（`NotificationOverlay`） | **采用数值语义，不采用宽度**：TAPIN 抽屉全宽，时长映射到 `--t-dur-3/4` | `components/overlays/Drawer` |
| M-07 | 结算圆环 200+450+3000ms、文字 1500ms、覆盖层 4650ms | C（`ResultsScreen` 系列） | **改造**：保留“圆环→评级→统计”编排，压缩到 ≤1.2s | [TAPIN_MOTION_SPEC.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/TAPIN_MOTION_SPEC.md) §6 |
| M-08 | 背景延迟 50ms 加载，离场取消 | C（`PanelBeatmapSet.cs` L202-217） | **采用**：词条预览/大图一律延迟请求并可取消 | `hooks/useDeferredResource` |
| M-09 | 滚动参数（ClampExtension=500、0.01/0.0035 衰减） | C（`ScrollContainer`） | **拒绝照搬**：Web 用原生滚动语义，只保留 `overscroll-behavior` 与边界回弹观感 | `styles/base.css` |
| M-10 | 长按 200ms 揭示背景 | C（`REVEAL_BACKGROUND_DELAY=200`） | **本期不采用**：原产品无对应动作，不得为模仿新增交互 | — |
| M-11 | 右键上下文菜单由整屏容器统一接管 | C（`OsuContextMenuContainer`） | **改造**：仅在词书/复习列表提供 ContextMenu，移动端用长按替代入口 | `components/overlays/ContextMenu` |
| M-12 | 悬停音效去抖、按下静音、音高随机 0.02 | C | **采用规则**：音效由状态事件触发，不由动画结束触发；实际播放归 O5 | `services/audio`（占位接口） |
| M-13 | Cookie 主视觉 + 彩色斜切菜单块 | A（资料 A 配图） | **改造**：保留 TAPIN 几何碎片与页面识别色，不引入 osu 品牌资产 | 现有 `js/geo.js` → React 几何层 |
| M-14 | Song Select 三栏：筛选带 / 列表 / 详情 | A + C | **改造**：词典用“筛选条 + 列表 + 词条详情”，但信息字段必须是词汇字段 | [TAPIN_PAGE_MAP.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/TAPIN_PAGE_MAP.md) |
| M-15 | 三级菜单条复用同一组件 | A | **采用**：`NavBar` + `SubNav` 同构，入口由数据驱动 | `components/navigation` |
| M-16 | 键盘导航与 stable 完全一致（方向键/回车/Esc） | A（官方更新） | **采用**：列表与选项键盘可达，焦点可见 | [TAPIN_INTERACTION_SPEC.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/TAPIN_INTERACTION_SPEC.md) §4 |
| M-17 | 覆盖层关闭后的短暂输入保护（防误开局） | A（官方更新） | **采用**：弹层 closing 期间屏蔽底层主操作，`--t-dur-2` | `OverlayHost` |

---

## 3. 采用清单（Adopt）

1. **路由与转场分离**：页面不负责“怎么进场”，只声明方向语义（tab/forward/up/back/swap）。
2. **单一筛选管线**：任何列表的筛选、排序、分组共用一个 criteria 对象与一条管线；页面不得各写一套 `filter()`。
3. **双选择模型**：`selectedId` 与 `focusedId` 分离；关闭详情返回时只保证可见，不改变已选项。
4. **指针意图判定**：按下→移动 >10px 视为拖拽；250ms 内第二次 click 视为双击；两者都不触发选中。
5. **覆盖层状态机**：`closed → opening → open → closing → closed`，每态只有一个 owner。
6. **延迟资源**：预览类资源 50ms 延迟请求，切走即取消。
7. **编排而非堆叠**：结算、评级、连击用一条绝对时间轴（`reveal(node, delay)`），禁止嵌套定时器。

## 4. 改造清单（Adapt）

| 机制 | osu! 做法 | TAPIN 改法 | 原因 |
|---|---|---|---|
| 页面转场 | 每个 Screen 自写 `FadeOut(300, OutQuint)` | 统一 `PageTransition` + 方向表 + 导航令牌 | 19 个页面不能各自写转场 |
| 结算节奏 | 3.65s 圆环 + 1.5s 文字 | 90/240/520/760 四档内完成，总时长 ≤1.2s | 学习结算需要快速进入下一轮 |
| 通知侧栏 | 320px 固定宽、600ms | 全宽抽屉、`--t-dur-3` 进出 | 移动端宽度语义不同 |
| 列表滚动 | 自定义衰减与越界回弹 | 原生滚动 + 边界回弹 + 可选虚拟化 | Web 原生惯性更符合用户预期 |
| 右键菜单 | 整屏容器接管 | 列表内 ContextMenu，移动端长按入口 | 触屏优先 |
| 音效 | osu 采样库 | 自建音效，规则借用（去抖/静音/音高微扰） | 版权与品牌 |
| 背景 | 谱面封面拼贴 + 高斯模糊 | 词书/词条主题色几何碎片 + 低透明度 | 现有几何系统已定义 |

## 5. 拒绝清单（Reject）

| 项 | 原因 |
|---|---|
| 直接映射 osu `ScoreRank`（D/C/B/A/S/SH/X/XH） | 与 TAPIN 13 档评级冲突；评级唯一来源是 `domain/scoring` |
| 3.65s 结算填充 | 学习节奏不合 |
| CS/AR/OD/HP 等玩法指标 | 词汇产品无对应字段，禁止为视觉对称硬造 |
| 把词典做成选曲大厅 | 词典必须保留释义、例句、朗读、语法 |
| 长按看背景 | 原产品无此动作，属无依据新增 |
| osu 品牌资产（cookie、字体、音效、插画） | 版权与品牌一致性 |
| 复制 osu 的 C# 组件架构 | TAPIN 用 React，只借机制不借实现 |
| 全局 `linear` 之外的任意曲线 | 动效必须落在 4 条 token 曲线上 |
| 覆盖层吞掉拖动/滚动 | 会锁死底层页面 |

## 6. TAPIN 不可变身份

无论借用多少 osu 机制，以下必须保持：

1. **几何碎片**：单色、不对称、斜切，装饰层 `pointer-events:none`。
2. **页面识别色**：home 紫 / dict 青 / study+review 粉 / extra 柠檬 / profile 薄荷 / settings+plan+stats 紫 / ai 柠檬 / exam+kb 淡紫。
3. **13 档评级**：SSS+ / SSS / SS / S+ / S / S- / A+ / A / A- / B+ / B / C / D，六种 tone。
4. **中文释义优先**：释义、例句翻译、语法解释不得退化为装饰。
5. **导航结构**：首页 / 词书 / 中央学习 / AI / 我的，五项不变。
6. **数据真实**：占位页不得放假数据、假进度、假排名。

## 7. 尚未验证项（E）

| 项 | 现状 | 处理 |
|---|---|---|
| osu 实机手感 | 未运行客户端，B 级 0 条 | 4.3 以源码常量 + 浏览器实测为准，不宣称实机复现 |
| 背景与信息面板同步帧序 | 未实测 | 不做逐帧承诺，按编排表实现 |
| 长按判定具体源码 | 未定位 | 本期不采用该交互 |
| 移动端滚动与桌面滚轮差异 | 未测 | 4.3 用真实设备/浏览器测量后补记录 |

## 8. 结论

TAPIN 从 osu! 借的是**结构与秩序**：管线化的列表、双状态选择、显式覆盖层、编排式动效、输入意图判定。不借的是**游戏语义与品牌外观**。所有机制进入 TAPIN 前必须经过第 6 节的身份检查，任何一条不满足即拒绝。

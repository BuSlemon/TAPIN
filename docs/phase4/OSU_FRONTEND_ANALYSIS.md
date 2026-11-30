# osu! lazer 前端分析报告（C4.1）

> 性质：表现层机制研究，不涉及 TAPIN 产品功能增删。
> 日期：2026-11-21
> 配套：[OSU_SOURCE_CODE_MAP.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/OSU_SOURCE_CODE_MAP.md)、[OSU_INTERACTION_SPEC.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/OSU_INTERACTION_SPEC.md)、[OSU_MOTION_SPEC.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/OSU_MOTION_SPEC.md)
> 铁律：osu! 只决定“如何呈现与交互”；产品功能以 [FEATURE_REGISTRY.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/product/FEATURE_REGISTRY.md) 与 [VOCAB_LEARNING_PRODUCT_RESEARCH.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/VOCAB_LEARNING_PRODUCT_RESEARCH.md) 为准。

## 1. 证据等级与获取方式

| 等级 | 含义 | 本轮数量 |
|---|---|---|
| A | 指定资料正文/配图直接证明 | 2 份资料 + 25 张首帖配图 |
| B | 实际运行 osu! lazer 客户端观察 | **0（未运行，见 §12）** |
| C | 公开源码直接证明 | 63 个源文件（2026-11-21 抓取） |
| D | 多项证据支持的推断 | 若干，逐条标注 |
| E | 尚未验证 | 若干，逐条标注 |

获取路径与限制：

- **资料 A**：`https://osu.ppy.sh/community/forums/topics/2221264?n=1`。直接 HTTP 抓取被 Cloudflare 安全验证拦截；改用真实浏览器访问成功，读取首帖全文并逐张查看 25 张配图。
- **资料 B**：`https://osu.ppy.sh/home/news/2025-07-12-osulazer-updates-july-10-2025`。直接抓取同样被拦截；通过内容镜像 `osu5.preview.roanh.dev` 取得正文，并用搜索结果片段交叉核对标题与段落。正文为 osu! 官方新闻稿，镜像只改变访问路径，不改内容。
- **源码**：`raw.githubusercontent.com` 读取 `ppy/osu` 与 `ppy/osu-framework` 的 master 分支；仓库目录树通过 GitHub HTML 解析（Contents API 触发 403 限流）。详细文件、类名、行号见源码地图。
- **客户端**：本轮未安装/未运行 osu!(lazer)，因此**没有任何 B 级实机观察**；不把网页截图、社区描述冒充实机。涉及动画时长的结论均来自源码常量（C），不声称逐帧实测。

## 2. 资料 A 档案（社区资料，非官方规范）

| 项 | 内容 |
|---|---|
| 标题 | `Game Client / Interface - osu!(lazer)` |
| 作者 | anaxii（社区用户，非 staff） |
| 发布 | 2026-07-03T13:01:35Z；最后编辑于约 4 个月前，共编辑 22 次 |
| 板块 | osu! 论坛 » Gameplay & Rankings（forum 13） |
| 规模 | 总帖数 9（首帖 + 8 回复），订阅 4，无分页 |
| 性质 | 个人撰写的客户端界面指南；无置顶、无公告标记、无工作人员徽章。**不得称为官方开发规范** |
| 质量 | 结构完整、元素编号细致；但存在拼写/编号错误（如 “Accruacy” 指 OD、“1.1 Multi menu” 序号错位），引用时需校对 |
| 用途 | 作为“当前 lazer 界面包含哪些区域与操作”的入口地图；具体行为仍需源码/官方更新交叉验证 |

首帖目录：首次启动引导 → 主菜单 → Play/Multi/Edit/Playlists/Daily Challenge/Lounge/Ranked Play/编辑器 → Song Select（信息、排序分组收藏、搜索星级、排行榜、轮播、工具箱）→ Results（扩展结算、选项、奖牌）。

## 3. 资料 B 档案（官方更新，2025-07-10）

官方新闻《osu!(lazer) Updates: July 10, 2025》，作者 0x84f、Walavouchey。与表现层直接相关的条目：

| 条目 | 官方原文要点 | 表现层含义 |
|---|---|---|
| 新版 Song Select 转正 | “The new song select design has now replaced the old one.” 上一版本中旧/新设计并存，新版需通过（不太秘密的）按键进入 | 2026-07 社区指南描述的新三栏布局即当前默认，不是实验分支 |
| 长按揭示背景 | 长按 Song Select 中部空白区域可查看完整谱面背景 | 空白区是有效交互面；长按是“临时查看”而非切换状态 |
| 返回按钮扩展 | back button now being extended to the corner | 返回热区扩大到屏幕角落，降低精准点击成本 |
| Mod 选择退出后的防误触 | play (osu!) button not being actionable as soon as you exit mod select | 覆盖层关闭后存在短暂输入保护，避免“关闭即误开局” |
| 键盘导航对齐 stable | song select keyboard navigation now completely matching osu!(stable) | 键盘导航是一等交互，不是鼠标的补充 |
| 背景模糊恢复 | background blur option has been re-added for song select | 模糊是可选视觉层，不是硬编码装饰 |
| 排行榜提示改进 | leaderboard hover tooltip design improved to make more sense | 悬停提示承载解释信息，需与排行榜行结构匹配 |
| 游戏内排行榜 | Gameplay leaderboards available in playlists and daily challenge | 排行榜组件被复用到多个场景，不是 Song Select 专属 |
| 皮肤编辑器 | 可切换游戏内排行榜是否折叠；可外部编辑皮肤文件 | 排行榜/皮肤属于可配置元素，存在“完整/折叠”两态 |

同页还记录：自动 offset 校准改进、判定窗口与 stable 对齐、编辑器 kiai/滑条锚点修复。这些属于游戏逻辑，不作为 TAPIN 表现层依据。

## 4. 首次启动引导（A）

官方/社区资料一致：首次启动有 5 页引导——Language、UI Scaling、Obtaining Beatmaps、Import、Behaviour；设置页顶部可随时重新运行 `Run setup wizard`。

表现层启示（机制级）：

- 引导是**分页向导**，不是一次性长表单；每页只做一个决策。
- 全局缩放是首要设置项，说明布局必须按缩放而不是固定像素设计。
- 导入是独立步骤，且明确提示“大量导入可能暂时卡顿”——长任务需要预期管理。

## 5. 主菜单（A：文字 + 25 张配图）

### 5.1 结构

- 顶部横贯全宽的导航条，约屏高 7%（1280×720 截图目测，±3–5%）：
  - 左：osu! 标识、Home、4 个模式指示点。
  - 右：News、Changelog、Wiki、Rankings、Beatmap Listing、Chat（F8）、Social（F9）、用户、时钟/会话时长、通知铃。
- 视觉主体：左侧偏中、直径约屏宽 22% 的粉色 osu! cookie 圆钮，白色粗描边，按 BPM 脉动；无歌曲时 60 BPM 慢脉动，周围有声谱条与放射三角碎片。
- 主菜单条位于垂直约 50%：settings（深灰）、play（蓝紫）、edit（橙黄）、browse（亮绿）、exit（洋红）五块斜切四边形；图标在上、小写标签在下；cookie 压在 settings 与 play 交界处。
- 底部约 85% 高度：约占宽 55% 的推广横幅；背景暗紫罗兰、线框三角、人物立绘，整体压暗且中度模糊。
- 右上角另有 pp、等级等账户信息（Results 截图延续该顶栏）。

### 5.2 信息层级

1. cookie 字标最大。
2. 菜单标签小号加粗小写。
3. 顶栏图标单色。
4. 注释编号最小、白底黑字。

### 5.3 交互路径

- `Esc` 退出客户端；`P/E` 进入 Play/Edit；`Ctrl+O` 设置；`Ctrl+B` 浏览；`Alt+Home` 回主菜单。
- Home 图标“立即返回”，与返回栈语义不同。
- 音乐播放器展示当前曲目元数据，点击可跳过/暂停/循环。
- 通知铃打开右侧通知侧栏；聊天/社交是覆盖层，不是页面。

### 5.4 可移植机制（非视觉复制）

- 顶栏 = 全局导航 + 全局状态 + 覆盖层入口，页面内容不重复实现。
- 主导航用**形状与色彩区分动作**，但每个色块都承载真实入口；装饰碎片不承担交互。
- 全局快捷键与鼠标入口并存，且快捷键在资料中有明确标注。

## 6. Play 菜单与二级页面（A）

### 6.1 结构

- Play 菜单为横向裁切带（1279×388，上下各约 15% 黑边），菜单条位于垂直中央、高约图高 22%。
- 最左约 12% 宽为深藏蓝 back 块；cookie 圆钮压在约 20% 处并上下溢出；随后 4 块紫色渐变平行四边形：solo、multi、playlists、daily challenge，各约 17% 宽。
- Multi 菜单同构：back + cookie + lounge（沙发）/ ranked play（皇冠）+ 右侧空置长条。
- Edit 菜单：back + beatmap editor / skin editor。
- 所有二级菜单均有 `Esc` 返回，且给出首字母快捷键（P/M/L/D；Lounge M、Ranked R；B/S）。

### 6.2 机制

- **同一套菜单条组件**复用于 Play/Multi/Edit，只换条目与图标；不是每页重写。
- 返回块固定在左端，cookie 作为品牌锚点跨层保持位置，形成空间连续性。
- 选中态靠色块/图标/标签组合，不靠细边框。

## 7. Song Select（最高优先级）

### 7.1 布局（A：1920×1080 截图目测，±3–5%；C：源码常量）

| 区域 | 位置/比例 | 内容 |
|---|---|---|
| 左侧信息/排行榜栏 | 约 36% 宽 | RANKED 徽章、大号标题、作者、播放/爱心/时长/BPM、星数胶囊、CS/AR/OD/HP 四列、Details/Ranking 标签页、#1–#5 排行榜、Personal Best、底部四个动作块 |
| 顶部中段搜索区 | 约 40% 宽 | 搜索框与匹配数、星级范围滑杆、Show converts、Sort/Group/Collection 三个下拉 |
| 右侧谱面轮播 | 约 40% 宽 | 竖向堆叠卡片；选中卡放大左移，相邻卡缩小、降亮、内缩；含封面、标题、难度、RANKED、星数 |
| 底部右侧工具箱 | 右下角 | Mods（绿）、Random（蓝）、Options（紫）；back 为粉色，位于左栏底部 |
| 背景 | 全屏 | 大量封面拼贴 + 强高斯模糊 + 暗色叠层；主色蓝紫、粉色高光；cookie 水印在右下被裁约 1/3 |

源码佐证：`FilterControl.HEIGHT_FROM_SCREEN_TOP = 141 - corner_radius`、`corner_radius = 10`；`BeatmapCarousel.SPACING = 3f`；`PanelBeatmapSet.HEIGHT = CarouselItem.DEFAULT_HEIGHT * 1.6f`；`ResultsScreen.BACKGROUND_BLUR = 10`。这些说明布局是“顶部固定筛选带 + 可伸缩内容区”，不是随意漂浮。

### 7.2 信息组织

**排序（11 种，A）**：Artist、Author、BPM、Date Added、Date Ranked、Date Submitted、Difficulty（星数）、Last Played、Length、Source、Title。

**分组（16 种，A）**：None、Artist、Author、BPM（10 的倍数）、Collections、Date Added、Date Ranked、Difficulty（向下取整）、Favourites、Last Played、Length（≤1 分钟到 ≥10 分钟）、My Maps、Rank Achieved（D 到 Silver SS）、Ranked Status、Source、Title。

**搜索（A）**：默认全文检索，只显示包含所有指定词的结果；可叠加条件过滤。源码中筛选是管线：`BeatmapCarouselFilterMatching → BeatmapCarouselFilterSorting → BeatmapCarouselFilterGrouping`，全部读取同一 `Criteria`（C）。

**星级（A）**：双滑块选择区间（如 5.0–7.5 星）。

**Show converts（A）**：仅 taiko/catch/mania 出现，控制是否显示从 osu! 转谱的图。

**收藏（A）**：`Manage collections...` 覆盖层创建集合；集合筛选状态持久化到配置（C：`FilterControl.configCollectionFilter`）。

**排行榜（A）**：Scope（Local/Global/Country/Friend/Team；后三者需 supporter）；Sort（Score/Accuracy/Max Combo/Misses/Date）；Selected Mods 过滤；最多前 100 可看回放。

**轮播（A）**：谱面集 → 难度两级；谱面集行显示标题、作者、状态；点击展开难度。

### 7.3 交互

- **选中态**：源码维护 `keyboardSelection` 与 `selection` 双选择；`CurrentGroupedBeatmap`/`CurrentBeatmap` 分离；从子页面返回时 `VisuallyFocusSelected = true`，保证选中项可见（C）。被过滤掉的键盘选择返回 null，不残留幽灵选中（C）。
- **右键菜单**（A）：谱面集 7 项（Expand/Edit/Details/Copy link/Collections/Restore all hidden/Delete），难度 9 项（Play/Edit/Details/Copy link/Collections/Mark as played/Clear local scores/Hide 等）。源码由 `OsuContextMenuContainer` 包住整屏统一接管（C）。
- **长按看背景**（A + C）：长按中部空白区查看完整背景；源码存在 `REVEAL_BACKGROUND_DELAY = 200`（C），但长按判定的具体代码本轮未定位（E）。
- **滚动**（C）：`ScrollContainer` 用 `Current/Target` 双值，`ClampExtension=500` 允许越界回弹；滚动衰减 `DistanceDecayScroll=0.01`，拖拽 `0.0035`，越界 `0.012`；速度阈值 `0.1`；滚动条宽 10、内边距 3。滚动时背景图不逐项加载：`PanelBeatmapSet` 延迟 50ms 取当前项背景，离场取消（C）。
- **键盘导航**（A：官方更新明确与 stable 完全一致）：方向键移动、回车进入、Esc 返回；焦点与鼠标选择分离，避免滚动时抢焦点。
- **悬停提示**（A/B）：排行榜 hover tooltip 经官方改进；个人最佳即使来自其他客户端版本也显示。
- **返回**（A）：back 热区扩展到屏幕角落；从 mod 选择退出后 Play 按钮短暂不可用，防误触（B 官方说明）。
- **滚动/拖拽中**（C）：悬停音效在 `HasAnyButtonPressed` 时直接不播，避免滚动时“哒哒”声。

### 7.4 动画（A 描述 + C 常量，详见 Motion Spec）

- 页面自身淡入淡出约 300ms `OutQuint`；`ScreenStack` 不做转场（C）。
- 标题楔形 `corner_radius=10`，超长标题使用 `MarqueeContainer` 跑马灯；淡入/淡出为 `ENTER_DURATION/3`（约 100ms，C）。
- 元数据楔形切换 `transition_duration = 300`（C）。
- 选中卡放大/相邻卡缩小，是轮播状态变化的一部分，不是独立装饰动画。
- 背景切换与信息面板切换需协同：资料描述为整体呈现，源码以选中项驱动；具体同步帧序未实测（E）。

### 7.5 不能直接照搬的点

- osu! 的 Song Select 是“选曲—开局”游戏流程；TAPIN 的词典/词书必须保留检索、释义、学习入口，不能变成选曲大厅。
- 谱面状态（Ranked/Loved/Graveyard）对应不到单词；TAPIN 只能映射“掌握度/词书状态”，且字段定义以既有数据为准。
- CS/AR/OD/HP 是玩法参数，不是词汇字段；不得为视觉对称硬造指标。

## 8. Results（A + C）

### 8.1 布局

- 中央竖向圆角卡：约宽 26%、高 85%（1280×720 目测）；顶部封面、用户名胶囊、曲名/难度、评级圆环、超大分数、Mod、谱师。
- 左侧历史成绩横向卡片带：3 张可见，每张约占宽 9–10%，含名次、评级/头像、Great/OK/Meh/Miss、滑条判定、Max Combo、Acc、分数条。
- 底部动作条：左 back（粉）、中部亮绿宽按钮（重试等）、右侧图标按钮。
- 背景严重模糊的灰紫插画；主体对比强。
- 扩展结算：深灰圆角面板，顶部总分 + 星数胶囊 + 评级环 + 难度；中部 ACCURACY/MAX COMBO/PP 三列；下方 GREAT（青）/OK（绿）/MEH（橙）/MISS（红）四列；再一行 SLIDER TICK/END/SPINNER BONUS/SPIN；底部日期。

### 8.2 信息与流程

- 评级（A）：SS 100%、S 无 miss 且 95–99%、A 90–99%、B 80–89%、C 70–79%、D <70%。这是 osu! 规则，**不得替换 TAPIN 的 S/S+/SS/SSS/SSS+**（C：`ScoreRank` 只有 D/C/B/A/S/SH/X/XH，无 SS/SSS/SSS+）。
- 扩展统计（A）：Score、Star rating、Mode、Difficulty、Accuracy、Max combo、PP、Great/OK/Meh/Miss、Slider tick/end、Spinner bonus/spin、Played 时间。
- 操作（A）：Replay、Retry、Collections、Favourite。
- 奖牌（A）：满足条件时解锁；有独立揭晓动画（C：400/900/800ms 等，见 Motion Spec）。
- 结算动画（C）：准确率圆环 200ms 出现 → 450ms 延迟 → 3000ms 填充（总 3650ms）；评级文字 1500ms 出现；评级圆点 150ms 后 800ms 填满；覆盖层在 4650ms 后恢复；背景模糊 10。

### 8.3 可移植与不可移植

| 可移植 | 不可移植 |
|---|---|
| 结算主视觉（大分数 + 评级 + 统计分层） | osu! 评级阈值/PP/奖牌条件 |
| 圆环填充与文字延迟出现的编排 | 3 秒填充时长（学习结算可能过长，需 4.2 定） |
| 卡片展开/收起时序 | 历史成绩横条的游戏语义 |
| 评级驱动音效的“分级反馈”思路 | 版权音频素材 |

## 9. 其他界面与覆盖层（A + C）

| 界面 | 事实 | 机制 |
|---|---|---|
| 设置 | 左侧 options 侧栏；顶部可重跑向导 | 覆盖层而非新页面；设置分组 |
| 通知 | 右侧侧栏；显示下载进度、系统警告、消息、好友动态 | `NotificationOverlay.WIDTH=320`、`TRANSITION_LENGTH=600`；通知本体 200ms 淡入、600ms 淡出；Transient 不进历史（C） |
| 聊天 | `F8` 切换全局聊天覆盖层 | 覆盖层可叠加在任意页面 |
| 社交 | `F9` 切换 dashboard（好友/在线） | 覆盖层 |
| 音乐播放器 | 显示曲目元数据；点击跳过/暂停/循环 | 全局状态，不随页面销毁 |
| 谱面/皮肤编辑器 | 独立创作流程；皮肤编辑器以当前背景音乐预览 | 复杂编辑器不并入主页面 |
| 奖牌覆盖层 | 与 MedalAnimation 配套 | 覆盖层承载“一次性庆祝” |

源码机制：`OverlayContainer` 继承 `VisibilityContainer`，有明确 `Show/Hide/ToggleVisibility` 状态机；隐藏时同时关闭定位/非定位输入传播；`DragBlocksClick => false`（覆盖层不吞拖动点击）（C）。这解释了为什么覆盖层能与底层页面共存而不互相锁死。

## 10. 组件体系（C 为主）

| 层 | osu! 实现 | 职责 | TAPIN 可借鉴点 |
|---|---|---|---|
| 场景 | `OsuScreen` + `ScreenStack` | 页面栈、生命周期、退出许可 | 栈只管理加载/挂起/过期；转场放页面层 |
| 容器 | `CompositeDrawable` / `Container` / `ScrollContainer` | 内部子层排序、内容层约束、滚动 | 分层容器 + 统一滚动参数 |
| 列表 | `BeatmapCarousel` + `PanelBeatmapSet` + `Panel` | 筛选管线、双选择、选中辉光、展开 | 筛选/排序/分组三段式；选中态单一来源 |
| 信息 | `BeatmapTitleWedge` / `BeatmapMetadataWedge` | 标题/元数据楔形、跑马灯 | 信息面板分区，不把长文本塞进列表行 |
| 筛选 | `FilterControl` | 搜索、星级、转谱、收藏 | 顶部固定筛选带 |
| 按钮 | `OsuAnimatedButton` / `OsuClickableContainer` | 悬停底色、禁用态、音效 | 交互反馈与音效绑在基础组件 |
| 覆盖层 | `OverlayContainer` / `NotificationOverlay` | 可见性状态机、通知分组 | 覆盖层独立状态，不与页面状态混用 |
| 结算 | `ScorePanel` / `AccuracyCircle` / `StatisticsPanel` / `MedalAnimation` | 卡片展开、圆环、统计、奖牌 | 编排可复用，数值需 TAPIN 自定 |

## 11. 布局系统（A 目测 + C 常量）

1. **全屏背景层**：模糊封面/插画 + 暗色叠层；前景面板半透明深色（谱面信息细节图约 85% 不透明）。
2. **顶部固定带**：全局导航；Song Select 另有筛选带（约 141px 从顶部，含圆角 10）。
3. **主内容三栏/两栏**：信息 + 列表 + 辅助面板；窄屏必须重排（资料未给移动端，E）。
4. **底部动作带**：主要动作靠左/中，危险或次要动作靠右。
5. **覆盖层**：右侧通知、左侧设置、独立弹窗；不挤压主布局。
6. **圆角与间距**：标题楔形 10、筛选 10；轮播卡间距 3；通知圆角 6；结算卡 130/360 宽、385/586 高（收缩/展开）。
7. **响应式**：官方资料只给桌面比例；最小窗口行为未验证（E）。TAPIN 必须按自身断点重设计，不能假设 osu! 比例直接可用。

## 12. 资料缺口与限制（必须如实记录）

| 项 | 状态 | 影响 |
|---|---|---|
| osu! 客户端实机观察 | **未执行**（B=0） | 无法声称实测手感、帧率、真实动画曲线 |
| 视频/逐帧分析 | 未执行 | 动画结论来自源码常量与静态截图，不是逐帧测量 |
| 精确颜色/字体 | 未提取 | 截图只能定性描述；不得把目测色值写成官方 Token |
| 精确像素尺寸 | 部分：源码常量（C）；截图比例（A，±3–5%） | 布局比例只作参考，不作 TAPIN 硬约束 |
| 长按判定代码 | 未定位（E） | 只确认 200ms 揭示延迟常量 |
| 移动端/触屏 | 资料未覆盖（E） | TAPIN 移动端需自行设计，不能照搬 |
| 社区帖准确性 | 有拼写/序号错误 | 与官方更新、源码交叉验证后使用 |
| 皮肤/主题变量 | 未研究完整皮肤 schema | 不能承诺“像 osu! 一样可换肤” |

## 13. 机制级结论（供 4.2 映射，不涉及功能增删）

1. **页面栈与转场分离**：栈负责生命周期，页面负责进出场；TAPIN 的路由层不应内置唯一转场（C）。
2. **筛选是三段管线**：匹配 → 排序 → 分组，共享同一条件对象；TAPIN 词典/词书可直接采用该结构（C）。
3. **选择状态必须双轨**：鼠标选择与键盘选择分离，过滤后清理幽灵选中，返回时保证可见（C）。
4. **长任务与高频操作要防误触**：覆盖层关闭后的输入保护、双击抑制第二次单击、拖拽阻止点击（A/C）。
5. **列表性能靠延迟取图与离场取消**：不为每个列表项预加载重资源（C）。
6. **动画按属性分组并可被同组替换**：避免多个动画争夺同一元素（C）。
7. **覆盖层是状态机**：显示/隐藏同时管理输入传播，不与页面状态混用（C）。
8. **结算编排可借鉴、数值必须自定**：评级体系、时长、音效资源均不能照搬（A/C）。
9. **视觉语言是“暗底 + 高饱和色块 + 强对比文字”**，色块必须区分“可交互/装饰”（A）。
10. **产品边界**：以上只解决“怎么呈现”；TAPIN 提供什么内容由词汇产品研究与既有 F 编号决定。

## 14. 证据索引

- 资料 A：`https://osu.ppy.sh/community/forums/topics/2221264?n=1`（2026-11-21 浏览器访问；25 张配图逐张查看）
- 资料 B：`https://osu.ppy.sh/home/news/2025-07-12-osulazer-updates-july-10-2025`（镜像 `osu5.preview.roanh.dev`，2026-11-21）
- 源码：见 [OSU_SOURCE_CODE_MAP.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/OSU_SOURCE_CODE_MAP.md) §1–§10（63 文件，master，2026-11-21）
- 旧研究：[osu-lazer-ui-research.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/osu-lazer-ui-research.md)、[osu-reference-report.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/osu-reference-report.md)（部分类名已过期，以源码地图 §9 命名漂移表为准）

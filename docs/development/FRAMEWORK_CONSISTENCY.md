# 框架一致性检查记录

> 版本：V1.0｜日期：2026-11-21
> 范围：本轮新建的全部蓝图/规格文档 ↔ 真实代码
> 方法：文件存在性检查、类名检索、数据结构核对、页面渲染结构对照
> 结论：文档基线通过；发现并修正 9 处「文档写错/写成规划」的问题；保留 6 项待确认决策。

## 1. 文档覆盖检查

| 目录 | 要求 | 实际 | 结果 |
|---|---|---|---|
| `docs/product` | 4 份 | PRODUCT_BLUEPRINT、FEATURE_REGISTRY、USER_FLOWS、DATA_ARCHITECTURE | PASS |
| `docs/design-system` | 7 份 | TOKENS、TYPOGRAPHY、COLOR、SPACING、GEOMETRY、MOTION、INTERACTION | PASS |
| `docs/pages` | 12 份规格 + 模板 + 原型 | 12 份 + `_PAGE_SPEC_TEMPLATE.md` + `PAGE_LAYOUT_PROTOTYPE.md` | PASS |
| `docs/components` | 2 份 | COMPONENT_REGISTRY、COMPONENT_STATES | PASS |
| `docs/development` | 3 份 | IMPLEMENTATION_PLAN、CHANGELOG、REGRESSION_TESTS（+ 本文件） | PASS |
| 合计 | 28 份 | 31 份（含模板/原型/本记录） | PASS |

## 2. 类名核对（文档 ↔ 代码）

发现以下类名在文档中存在、但代码中不存在，已修正：

| 文档原写法 | 真实代码 | 修正 |
|---|---|---|
| `.sx-bar` | `.sx-prog` / `.sx-prog__bar` / `.sx-count` | LEARNING_SPEC、REGISTRY |
| `.sx-qhead` | `.sx-question` / `.sx-reading` | LEARNING_SPEC、REGISTRY |
| `.sx-main` / `.sx-sent` | `.sx-stage` / `.sx-slab` / `.sx-sentence` | LEARNING_SPEC、REGISTRY |
| `.rx-hero` / `.rx-rank` / `.rx-score` | `.rx-grade` / `.rx-letter` / `.rx-band` | RESULT_SPEC、REGISTRY |
| `.rx-stats` / `.rx-acc` | `.rx-judge` / `.rx-exp` / `.rx-band` | RESULT_SPEC |
| `.stat-grid` | `.pstats`（我的）/ `.stat-hero` `.stat-mini`（统计） | PROFILE_SPEC、STATISTICS_SPEC、REGISTRY |
| `.heat` / `.chart` | `.bars` / `.grade-row` | STATISTICS_SPEC、REGISTRY |
| `.dd-eg` / `.dd-kv` / `.dd-meta` | `.dd-ex` / `.dd-info` / `.dd-row` / `.dd-stats` | WORD_DETAIL_SPEC、REGISTRY |
| `.rx-rank`（评级） | `.rx-letter` | RESULT_SPEC、REGISTRY |

## 3. 数据结构核对

| 项 | 文档初稿 | 真实代码 | 修正 |
|---|---|---|---|
| 存储键 | `wordflow_db_v1`（旧文档） | `localStorage['wordflow.db.v1']` | DATA_ARCHITECTURE 显式纠正 |
| 当前会话 | `currentSession = session` | `currentSession[lang] = sessionId`，本体在 `sessions[id]` | 已修正 |
| 会话字段 | queue/index/answers | `items[] / combo / counts / queueOffset` | 已修正 |
| 事件 | 单一简化结构 | 正式事件与通知事件两种形状，按 `source` 区分 | 已补 |
| 结算 | score/grade/correct/total | `finalScore/finalGrade/correctCount/totalCount/...` | 已修正 |
| 评级 | 97 S… | 与 `grade.js` 一致 | 已锁定，禁止改 |

## 4. 实现状态核对

| 项 | 文档处理 |
|---|---|
| 词条页整句朗读/逐词高亮/语法区 | 代码不存在，已标为「规划」，未写成已实现 |
| 复习独立页 | 代码不存在，REVIEW_SPEC 提供 A/B 方案 |
| 学习计划完整页 | 当前是「学习偏好」，已标「部分实现」 |
| 设置中心 G1–G9 | 音效/动画/音量/导入导出/重置已实现；账号/资料/学习系统/个性化部分或未实现，已分别标注 |
| AI 训练计入统计 | 代码未写 events，已标「规划/待确认」 |
| 通知自动续题 | 已实现，已固化 1.8s/2.8s 与清理规则 |

## 5. 页面顺序核对

| 页面 | 代码实际顺序 | 规格顺序 | 结果 |
|---|---|---|---|
| 首页 | 品牌 → 连续/Combo → 开始/进度 → 计划/复习 | H1–H7 | PASS |
| 学习 | sx-top → stage → grid/input → foot | L1–L9 | PASS |
| 结算 | grade → band → judge → cmp → exp → actions | S1–S10 | PASS（用时/提示未展示，已记录） |
| 词条 | dd-top → hero → senses → example → syn → stats → info → actions | W1–W9 | PASS（W5/W8 规划） |
| AI | page-head → scene → card → gram → opts → fb | A1–A9 | PASS |
| 我的 | profile-head → pstats → hrow → 通知块 | U1–U7 | PASS |
| 统计 | 今日 → 词库分布 → 近 7 日 → 评级 → 题型 → 通知 → 历史 | T1–T8 | PASS（T4 周期切换规划） |
| 设置 | 学习体验/动画/数据 | G1–G9 | 部分，已标差距 |

## 6. 残留问题（不阻断蓝图确认）

1. 约 313 条词条无中文释义，当前显示占位；属数据缺口。
2. ~~`DIR/NAV_OF` 存在 `review` 路由残留，无 screen。~~ 已解决：`#screen-review` 与路由对应。
3. ~~`tapin-base.css`、`tapin-components.css`、`tapin-study.css` 未加载，需清理或评估。~~ 已清理：三个文件从未进入加载链，已删除。
4. ~~首页存在未调用的模板片段（`notifStrip/compHtml/moodRow/resumeCard`）。~~ 已清理：连同 `ICON_BELL/clockOf/compShort/view` 一并移除。
5. ~~词条页缺整句朗读与语法区，需在阶段 11 补齐或明确不做。~~ 已实现：`sentenceSay` + 逐词高亮 + 语法卡。
6. ~~AI 训练未写正式统计，需 D-03 决策。~~ 已实现：写 `ai_training` 并计入统计，不改 SRS。

## 7. 待用户确认决策

D-01 复习独立页 A/B；D-02 计划页范围；D-03 AI 是否计入正式统计；D-04 设置中心分组范围；D-05 词书筛选范围；D-06 数据同步阶段。

## 8. 检查结论

- 文档与代码的**区域结构、类名、数据字段**已完成一轮对齐。
- 规划内容与已实现内容已分离，未发现「把规划写成已实现」的表述。
- 蓝图可作为阶段 11 的前置依据；待用户确认 D-01～D-06 后进入重构。

## 9. 第一轮落地后的复核（2026-11-21）

已实现并回归：
- 复习：`review` screen 与 `DIR/NAV_OF` 对齐；首页入口、分类、列表、开始会话均通过。
- 计划：`plans` 新字段读取自动补齐；步进、日期、学习日、保存、重置通过。
- 设置：昵称、语言、EXTRA 开关、通知入口、数据管理通过。
- 词条：例句整句朗读、逐词高亮、语法卡通过；无语音降级提示正常。
- AI：`source:'ai_training'` 事件写入，`Store.stats` 计入，`progress` 不变。
- 响应式：360/390/430 三档无横向溢出。
- 控制台：逐屏无 pageerror。

仍未处理（不阻断本轮）：
- 约 313 条词条无中文释义（数据阶段）。
- 数据导入回滚、计划暂停、词条语法详情展开（后续增强）。
- 答题选项、反馈条、列表行的组件抽离（批次 6 后续）。

锁定决策：D-01/D-02/D-03/D-04 均采用推荐方案 A；D-06 维持本地优先。

## 10. P2 落地后的复核（2026-11-21）

已完成：
- 批次 0：删除 3 个未加载 CSS；移除首页 6 个未调用函数与 `view`；`review` 路由已无残留。
- D-05：辞书首页新增「全部/未开始/进行中/已完成」筛选；阶段由 `dictStats` 真实计算；`aria-pressed` 同步；搜索时跨全部辞书；筛选无结果时显示空状态。
- 批次 6 第一批：`W.UI.pageHead(opt)` 为唯一页面头部实现；`screens-dict/profile/kb/kbquiz` 改为委托，页头标记不再重复。
- 缓存：`sw.js` 升级 `tapin-shell-v24`。

验证：
- `node --check` 全部通过。
- 390×844：筛选 4 档状态正确（全部 18 张、未开始 16 张且不含个人词库、进行中/已完成 0 张并显示空状态）；搜索 60 条结果不受筛选影响。
- 12 屏逐屏渲染无 pageerror；无横向溢出。
- 计划/设置/知识库/辞书词表页头标题与返回键正常。

## 11. 五项增强后的复核（2026-11-21）

已完成（此前 §9「仍未处理」中的 4 项）：
- 数据导入回滚：`importData` 失败自动回滚，成功后写 `tapin.import.backup.v1` 快照；设置页可恢复上次导入前数据。
- 计划暂停/恢复：`plans.paused/resumedAt`，计划页与首页显示暂停态；手动学习/复习不受影响。
- 词条语法详情展开：语法卡头部可展开/收起，`aria-expanded` 同步。
- 中文释义：通用词库首要义项缺口归零；专题词约 254 条与约 750 个次要义项仍缺，占位显示、不以英文冒充（§6 第 1 项部分关闭）。

另：F-706 通知转化口径统一为「唯一词 + 触达后正式作答」，统计页文案同步。

验证：390×844 探针全绿（转化 3/1/33%、暂停态与恢复、无效导入数据不变、备份恢复、语法展开、样本词中文）；8 页无 pageerror / 无横向溢出。缓存 `tapin-shell-v27`。

仍未处理（不阻断）：
- 专题词与次要义项中文缺口（数据阶段逐批补，需可靠来源）。
- 答题选项、反馈条、列表行的组件抽离（批次 6 后续）。

# TAPIN 最终验收报告

> 依据：《TAPIN 完整项目任务书》+《TAPIN 项目追加执行指令：几何碎片视觉系统、osu! 交互还原与架构重构授权》
> 日期：2026-11-20
> 运行环境：Chrome（headless=new + CDP，移动端 430×932 DPR2 模拟，桌面端 1280×900 手机框居中）；本地静态服务 `python -m http.server 8123`
> 说明：本报告只记录实际运行与源码核对结果，不以静态截图或单独动画 Demo 代替完整实现。

---

## 一、阶段执行状态

| 阶段 | 内容 | 状态 | 证据 |
| --- | --- | --- | --- |
| ① | 完整只读审计（10 项） | 已完成 | `docs/tapin-architecture-audit.md` |
| ② | 架构重构建议（保留/重构/重写范围） | 已完成 | `docs/tapin-refactor-decision.md` |
| ③ | 几何碎片设计系统 | 已完成 | `js/geo.js`、`css/wf.css`（v4 章节）、`docs/tapin-geo-design-system.md`、`artifacts/screens/01-home.png` 等 |
| ④ | 统一 Motion System | 已完成 | `js/motion.js`、`css/motion.css`、`docs/tapin-motion-system.md`、`artifacts/video/*.mp4` |
| ⑤ | 首页与结算页高保真 | 已完成 | `01-home.png`、`40-result-final.png`、`result-reveal.mp4` |
| ⑥ | 背词/释义/复习/词书/AI 页统一升级 | 已完成 | `10-study.png`、`41-wrong.png`、`42-combo3.png`、`02-08` 截图、`37-ai-hover.png` |
| ⑦ | 通知栏快速学习联调 | 部分完成（受平台限制） | `36-notif-expired.png`、`js/notify.js`、`sw.js`；平台限制见第七节 |
| ⑧ | 性能、数据、交互与兼容性测试 | 已完成 | 11 项回归 PASS、20 次连续切页、202ms 刷新落盘、`20/21` 桌面截图 |
| ⑨ | 最终验收 | 已完成 | 本报告 + 16 项交付清单 |

架构结论：**不整体重建**。保留 Store / 题库 / SRS / 评级 / 音效 / 词库 / 通知候选与调度数据；重写 Motion 与 Geo 两个系统、学习页释义交互与结算呈现；迁移、兼容与回滚方案见第二节。

### 在线部署

- 地址：https://37kpuw0uik1vsur5l3f.traesite.cn
- Site ID：`37kpuw0uik1vsur5l3f`
- 本次 Deployment ID：`dep_6b0130bebf08a7670a7c0be5`（2026-11-21 辞书引擎 V1.0 纠错补强）
- 历史 Deployment ID：`dep_6b012ed4239347c41f32baaf`、`dep_6b01043765c366e4d0047a93`、`dep_6b00fbfe59859459d651d952`、`dep_6b00f3112af1cbc9132b0ac9`、`dep_6b008b89a01c502e07fc24d7`、`dep_6b008579eb690f5f3aba8fc6`、`dep_6b008267b853fe050a8491ea`、`dep_6aff3eacd2ab081bf5d3782e`
- 状态：成功（StaticWeb，可见性：仅自己可见）
- 说明：与本地 `http://127.0.0.1:8123` 为不同源，localStorage 数据互不影响；线上首次访问为全新本地库。

### 追加修复与设计层接入（2026-11-21）

在保留现有浅色粉彩 + 紫色低多边形视觉与五块相连首页布局的前提下，完成以下追加工作：

1. **设计令牌与组件层**：新增 `css/tapin-tokens.css`（纯变量）、`css/tapin-screens.css`（纯新增类）、`js/ui.js`（`W.UI`：`pageHead/section/card/chip/stat/statRow/meter/gradeBadge/empty/listRow`），按 tokens → motion → wf → screens 顺序接入；不加载会覆盖既有 `.nav/.card/.btn` 的 `tapin-base/components/study`，确保视觉与排版不变。
2. **导航归属统一**：`js/app.js` 新增 `NAV_OF` 与 `data-navtab`，子页面正确高亮主标签（exam/kb→学习、plan→首页、stats/settings→我的、hidden/custom/dict-words→词书）。
3. **中文释义闸门**：`W.U.zhDef()` 只接受含汉字的义项；词条详情、词书列表、知识库新词、专项练习、学习提示与 AI 反馈均不再把英文当中文释义展示，缺中文时显示“暂无中文释义”，英文仅作次要参考。
4. **读音与语法学术修正**：助词朗读按日语实际读音（は→わ、へ→え、を→お）统一由 `sayOf()` 产出；语法分析把作为语法使用的短语识别为句型卡片，单个助词单独归入 `.basics` 并排在语法卡片之前。
5. **回归实测**：390×844 下 13 个页面逐页截图与导航校验无 pageerror；学习会话连续作答 6 题、通知中心发题→作答→反馈全链路通过；选择题选项 `latinOpts: []`，`badQ: 0`。
6. **缓存版本**：`sw.js` 升级为 `tapin-shell-v21` 并登记新增样式与脚本。

### 追加修复（2026-11-21 第二轮）

1. **整句朗读语调**：新增 `W.JaSeg.sentenceSay(text, mask)`，整句朗读保留原文汉字与标点（TTS 依赖汉字取词、标点断句），只把助词/助动词替换为口语读音（は→わ、へ→え、を→お）；AI 情景训练与学习页整句朗读统一走该函数，逐词高亮 `spans` 与句型分组同源。实测输出「彼わ毎日日本語お勉強しています。」，词界与标点完整。
2. **AI 答题音效**：`screens-ai.js` 答题时按正误播放 `W.Audio.play('combo', streak)`（随连击升调）或 `'wrong'`；实测点击选项后音效调用记录为 `combo 1`。
3. **通知自动续题**：`notify.js` 答题后按正误延时 1.8s/2.8s 自动载入待发送队列下一题；关闭抽屉、手动“下一题”、新推送、稍后提醒均会清理定时器，避免重复跳题。实测作答后 `notifCurrent` 自动变为新的 `pending` 题且抽屉保持打开。
4. **回归与缓存**：`node --check` 通过；390×844 下 12 个页面逐屏渲染无 pageerror；`sw.js` 升级为 `tapin-shell-v22`。

### 固定框架落地（2026-11-21 第三轮）

按已确认的产品蓝图执行第一批代码重构，保留浅色粉彩 + 紫色低多边形视觉与既有功能：

1. **独立复习页**：新增 `#screen-review`、`js/screens-review.js`、`.rv-*` 样式；展示待复习/逾期/已学、到期/易错/重点/全部四类；开始复习复用 `S.startReview`，不占正式新词队列；首页复习块改为进入概览。
2. **词条朗读与语法**：例句使用 `sentenceSay` + `readSentence`，逐词高亮；新增 `.dd-gram` 句型卡与 `.sa-basics` 基础助词分组；无语音环境提示降级。
3. **学习计划页**：`plans` 增加 `startDate/endDate/weekdays`（读取时自动补齐）；实现今日/本周进度、新词/复习步进、预计用时、日期、学习日、默认词书、出词顺序、最近完成记录、保存与重置。
4. **设置中心**：实现账号与资料、学习系统、声音与音效、视觉与个性化、通知、其他功能、数据管理七分区；昵称、当前语言、EXTRA 开关立即生效。
5. **AI 统计**：AI 作答写入 `events(source:'ai_training')`，计入全站正确率/趋势/题型统计，不更新 `progress` 与 SRS。
6. **缓存与回归**：`sw.js` 升级 `tapin-shell-v23`；360/390/430 三档无横向溢出；逐屏（home/dict/dict-words/dict-detail/plan/settings/profile/stats/ai/exam/kb/review）无 pageerror；复习会话 `kind:'review'`；AI 事件 source 正确；通知答题后自动下一题；计划保存持久化。

### P2 批次落地（2026-11-21 第四轮）

1. **批次 0 清理**：删除从未加载的 `css/tapin-base.css`、`css/tapin-components.css`、`css/tapin-study.css`；移除 `js/screens-home.js` 中未调用的 `ICON_BELL/clockOf/notifStrip/compHtml/compShort/moodRow/resumeCard` 与 `view` 状态。视觉与功能无变化。
2. **词书筛选（D-05）**：辞书首页新增「全部/未开始/进行中/已完成」进度筛选，阶段由 `dictStats` 真实计算；`aria-pressed` 与选中态同步；搜索期间跨全部辞书；无结果显示空状态；非「全部」时隐藏个人词库入口。
3. **组件抽离（批次 6 第一批）**：`W.UI.pageHead(opt)` 成为唯一页面头部实现，词书、我的、知识库、知识库测验四个页面改为委托；移除未使用的 `page-head__sub`。
4. **缓存与回归**：`sw.js` 升级 `tapin-shell-v24`；`node --check` 6 个 JS 文件通过；390×844 筛选四档实测（全部 18、未开始 16、进行中/已完成 0 并显示空状态）、搜索 60 条不受筛选影响；12 屏无 pageerror；无横向溢出。
5. **部署**：站点 `37kpuw0uik1vsur5l3f`，Deployment `dep_6b00f5dfeb690f5f3aba9d18`，status 9，进度 100%。

### P2 收尾（2026-11-21 第五轮）

1. **复习悬浮主操作**：`开始复习` 按钮从列表末尾移入 `.rv-dock`，挂载在 `.phone`、位于底部导航之上；页面滚动 400px 后位置不变，离开复习页由清理函数移除；底部留白 92px，列表说明不被遮挡。
2. **组件抽离（批次 6 第二批）**：`.sec-title` 统一由 `W.UI.section(title, extra)` 生成，覆盖词书、统计、设置、知识库、我的、专项、知识库测验；`screens-exam`/`screens-dict` 本地包装改为委托。
3. **无障碍**：全站交互元素新增 `:focus-visible` 焦点环；底部导航同步 `aria-current="page"`；toast 容器 `role="status" aria-live="polite"`；底部弹层补 `role="dialog" aria-modal="true"`。
4. **缓存与回归**：`sw.js` 升级 `tapin-shell-v25`；9 个 JS `node --check` 通过；390×844 实测悬浮层父节点为 `phone`、与导航间距 10px、滚动稳定、离开后移除；设置页 7 个小节结构完整；10 屏无 pageerror、无横向溢出。
5. **部署**：站点 `37kpuw0uik1vsur5l3f`，Deployment `dep_6b00f84c6db595e00eb823ff`，status 9，进度 100%。

### 第十二阶段：全站字体、排版与空间布局规范（2026-11-21 第六轮）

1. **字体体系**：`--t-font-cn/ja/en/num` 四套真实系统回退链，`body` 默认中文栈；日语内容通过 `renderNav` 写入的 `body[data-lang="ja"]` 启用 `--t-font-ja`（Inter → Noto Sans JP → Yu Gothic → Hiragino Sans），英文语言保持中文栈（Inter 优先），不误用日文字形；不加载外部字体、不打包大字库。
2. **语义阶梯**：Display XL 56 / Display L 40 / Display M 32 / Brand 24 / Page Title 22 / Stat 24 / H2 19 / H3 15 / Body 14.5 / SM 12.5 / XS 11 / Caption 10；字重 400–900 分层；行高 1.08–1.62、字距 -0.02em–0.04em 全部落 Token。页面标题全站统一 22px/800/-0.01em（修正辞书/统计/考试语料 `.home__brand` 24px 不一致）；小节标题统一 15px/800；`.ui-stat b` 与 `.rv-stat b` 统一 24px/900。
3. **数字与对齐**：Combo、成绩、统计、进度等 11 类数字块统一 `font-variant-numeric: tabular-nums` + `font-feature-settings: "tnum" 1`，实测计算属性为 `tabular-nums`；标题左对齐、核心内容居中、右侧统计右对齐；`.viewport/.sheet__panel/.shade__sheet` 增加 `overflow-wrap: break-word`，`html/body` 增加 `text-size-adjust: 100%`。
4. **间距与布局**：新增 `--t-space-1..12` 规范阶梯（4/8/12/16/20/24/32/40/48），`--t-s1..s8` 降为存量别名；`--t-page-x` 18px（与 `.screen` 既有边距一致，10 页实测一致）、沉浸页 `--t-page-x-bare` 16px、`--t-nav-h` 68px 且为唯一来源（`wf.css` 的 `--nav-h` 改为别名）、`--t-content-max` 430px；`.sec-title` 改用 `--t-space-*`；复习 `.rv-dock` 与导航间距实测 10px。
5. **缓存与回归**：`sw.js` 升级 `tapin-shell-v26`；`node --check js/app.js`、`sw.js` 通过；390×844 实测 10 页标题/小节/边距一致，`body[data-lang=ja]`、`.sx-word` 命中日文栈（40.95px）、`.sx-combo` 等宽；英文语言 `.sx-word` 为中文栈；360/390/430 三档无横向溢出；全部页面无 pageerror。
6. **文档与部署**：TYPOGRAPHY V1.1、SPACING_SYSTEM V1.1；站点 `37kpuw0uik1vsur5l3f`，Deployment `dep_6b00fbfe59859459d651d952`，status 9，进度 100%（55 文件 / 20.18MB）。

### 五项增强（2026-11-21 第七轮）

1. **F-706 通知转化口径**：按唯一词去重，`converted` 仅统计触达后发生的正式作答（`app_formal`/`app_review`）；统计页文案统一为“触达 / 触达后”。实测 contacted=3、converted=1、rate=33%、accuracy=100%。
2. **学习计划暂停/恢复**：`plans.paused/resumedAt`；计划页按钮在“暂停计划/恢复计划”间切换，hero 显示“计划已暂停”与暂停中的学习日，首页出现暂停提示；暂停只停计划队列，手动学习与复习不受影响；恢复写入 `resumedAt`，刷新后状态保留。
3. **数据导入安全**：`importData` 写入失败自动回滚（原数据完整），成功后写 `tapin.import.backup.v1` 快照；设置页提供“恢复上次导入前数据”。实测无效 JSON 提示“不是有效的 TAPIN 数据”、数据不变且无备份；有效导入后恢复，样本已学数回到导入前。
4. **词条语法详情展开**：语法卡头部改为按钮，`aria-expanded` 与 chevron 同步，展开显示用法/例句/例句翻译/近义/易错，再次点击收起；以 `ja-taberu` 实测 8 行详情与状态切换正确。
5. **中文释义补全**：新增 JA 17 义项 + 25 全缺词 + 8 核心词合并义项 + 18 通用词首要释义、EN 23 词覆盖；`expandEn` 支持 EN 覆盖、合并词条只补空缺。通用词库首要释义中文缺口归零；专题词 254 条与约 750 个次要义项仍缺，占位显示且不以英文冒充；`en-ounce` 因源数据缺失明确标注。
6. **缓存与回归**：`sw.js` 升级 `tapin-shell-v27`；`node --check` 全部 JS 与 `sw.js` 通过；390×844 探针五项全绿，首页/辞书/词表/词条/计划/设置/统计/AI 8 页无 pageerror、无横向溢出。
7. **文档与部署**：CHANGELOG、REGRESSION_TESTS（F-07/F-08 与口径用例）、FRAMEWORK_CONSISTENCY §11、FEATURE_REGISTRY F-706/F-906、PLAN/SETTINGS/WORD_DETAIL 规格 V1.1；站点 `37kpuw0uik1vsur5l3f`，Deployment `dep_6b01043765c366e4d0047a93`，status 9，进度 100%（55 文件 / 20.19MB）；匿名访问 307 跳转登录，私有站点门禁正常。

### 辞书引擎 V1.0（2026-11-21 第八轮）

1. **引擎交付**：新增 `engine/dict-core/cjk/morph/model/index/relations/match/ingest/api.js` 九个模块与 `data/dict-cjk-map.js`（Unihan 18.0.0）；`index.html` 按序加载，`js/app.js` 在首帧空闲调用 `WF.Dict.warmup()` 预热惰性索引。
2. **统一模型**：`WF.Store.allWords()` 为唯一数据源，47,325 条原始词条去重后 47,324 条（ja 30,046 / en 17,278）；`entryId` 沿用原词 id，导入词条 `imp-<hash>`；同形异读保留，不按拼写合并；质量分级 `verified/reviewed/unreviewed/ai`。
3. **检索与容错**：精确/读音/罗马音/简繁折叠/词形/前缀/搭配/子串/汉字/近义/释义多路召回；罗马音补宽松键，缺字纠错改首尾字分桶并按共同前后缀加权，且不再被已有结果条数阻断；乱码、URL、纯数字零误召回；CJK >10 字长句降级切分。实测日语表記/假名/罗马音/英语表記 Top-1 均 100%，日语词形 Top-1 96.8%、Recall@5 98.8%，英语词形 Top-1 94.0%、Recall@5 100%，缺字纠错 Top-1 82.4%、Recall@5 94.1%（MRR 0.877）。
4. **性能**：`substring` 仅零结果兜底、惰性索引空闲预热、`headwordCompact` 预存、纠错候选分桶；预热后 P50 0.26ms、P95 4.62ms、max 22.80ms（1,150 次查询）。
5. **关系与导入**：关系网络七类、边带来源与置信度、可增删；导入支持 JSON/JSONL/CSV/TSV/XML（≤8MB、≤20,000 条），批次持久化与回滚，AI 内容默认 `ai` 级。
6. **页面与 API**：辞书页接入 `WF.Dict.search/suggest/entry/relations/importText/rollback`，展示匹配依据、低置信标记、长句降级提示、关系展开与导入词条只读详情；`WF.Dict` 统一响应 `{success,data,error,meta}`，含 requestId、错误码、`searchAsync/suggestAsync` 取消与超时。
7. **验证**：7 个 Node 套件 362 项 + 指标 16 项 + 浏览器 390×844 20 项全部通过；截图 `artifacts/dictionary-engine/d10-dict-*.png`；文档 `docs/dictionary-engine/ARCHITECTURE.md`、`API.md`、`DATA_SOURCES.md`、`TEST_REPORT.md`，`PHASE0_AUDIT.md` 追加执行结果。
8. **缓存与部署**：`sw.js` 升级 `tapin-shell-v30`；站点 `37kpuw0uik1vsur5l3f`，Deployment `dep_6b0130bebf08a7670a7c0be5`，status 9，进度 100%（65 文件 / 20.58MB）；私有站点匿名访问仍 307 跳转登录。

---

## 二、架构审计与重构决策摘要

### 2.1 审计结论（10 项）

1. **技术栈**：零依赖静态 PWA，原生 DOM + `window.WF` 命名空间，无构建、无包管理器。优势是启动快、离线可用；劣势是缺少组件化与类型约束。
2. **路由与生命周期**：`App.go(name, params, opts)` + `App.stack`；每个屏 `render(el, params)` 返回清理函数。旧实现缺少统一转场令牌，快速切页可能出现回调乱序。
3. **组件结构**：按页面文件拆分（`screens-*.js`），无跨页组件层；几何与运动能力此前散落在各页面。
4. **状态管理**：单一 localStorage 数据库 `wordflow.db.v1`，`Store` 统一读写；UI 状态在页面闭包内。
5. **动画库**：原生 Web Animations API + CSS keyframes，无第三方动画库。
6. **渲染性能**：页面整体 `innerHTML` 重建 + 事件委托；碎片层为 SVG，`pointer-events: none`。
7. **业务与 UI 耦合**：答题记录、Combo、结算均由 Store 计算；动画可以读状态但不能写状态。
8. **通知调度**：页面内 15 秒 tick + Service Worker `showNotification`；页面关闭后无法保证分钟级定时（浏览器平台限制）。
9. **存储与迁移**：`wordflow.db.v1`、`SCHEMA = 1`，`migrate()` 对旧版本补齐字段，`importData()` 校验 `schemaVersion`。
10. **架构支撑度**：原架构可支撑业务，但无法支撑“多页面不同方向转场 + 可取消动画 + 几何层独立视差”的目标体验，因此 Motion / Geo 需要重建，业务层保留。

### 2.2 重构决策

| 模块 | 处理 | 原因 |
| --- | --- | --- |
| Store / SRS / 题库 / 评级 / 音效 | 保留 | 逻辑稳定，测试通过，重写风险高于收益 |
| 通知候选、调度、记录 | 保留并修复 | 数据必须保护；仅补充过期态与文案 |
| `js/geo.js` | 重写 | 原背景为静态装饰，无法贯穿组件与转场 |
| `js/motion.js` | 重写 | 原动画分散在页面，无令牌、无法取消 |
| 学习页释义交互 | 重写 | 原实现存在误触/自动跳题，需唯一“下一步”入口 |
| 结算页呈现 | 重写 | 原呈现无节奏，缺少评级弹性与数据依次补齐 |
| 路由外壳 `app.js` | 局部重构 | 保留 API，重排 `beginNav → pageOut → render → Geo.attach → enterPage` |

### 2.3 数据保护

- 存储键保持 `wordflow.db.v1`，品牌改为 TAPIN 不影响既有数据。
- 迁移前可通过“设置 → 导出数据”生成 JSON 备份；导入时要求 `schemaVersion`，迁移后校验 EXP、事件、进度、收藏、设置。
- 失败回滚：导入失败不写入，原库不变；导出文件包含 `app/schemaVersion/exportedAt/db`。

---

## 三、几何碎片视觉系统

- 统一 Token：主紫 `#7956E8`、深紫 `#4F35A8`、浅紫 `#B9A5FF`、粉 `#F29AD9`、浅粉 `#F9D6F1`、天蓝 `#8ED9F6`、浅蓝 `#D1F0FF`、青 `#8FE8E4`、暖黄 `#FFE0A1`、正文 `#40318B`。
- 10 种 CLIP 形状（不规则四边形、斜切矩形、平行四边形、梯形、锐角三角形、不规则多边形等），每个碎片独立纯色、独立透明度、独立图层；不存在碎片内渐变，也不存在整张背景渐变图。
- 9 个页面 preset（home/study/result/dict/plan/profile/ai/stats/settings），确定性伪随机（FNV hash + LCG），刷新不抖动。
- SVG 碎片层 `pointer-events: none`，实测 0 遮挡、0 横向溢出；按钮热区完整。
- 组件几何化覆盖：按钮、选项、释义板、结算评级、统计块、弹窗面板、底部抽屉、标签、进度条、设置行。
- 首页未恢复中央圆球；无标题右侧英文翻译；无多余注释小字；底部导航保持五栏。
- 详见 `docs/tapin-geo-design-system.md`。

---

## 四、Motion System 与 osu! 机制落地

### 4.1 落地机制

| osu! 机制 | 源码位置（研究结论） | TAPIN 落地 |
| --- | --- | --- |
| TransformSequence | `osu.Framework/Graphics/Transforms/TransformSequence.cs` | 分阶段 `play()` 组合 + 延迟表 |
| Easing | `osu.Framework/Graphics/Transforms/Easing.cs` | `W.Motion.EASE`（outQuint/inQuad/outBack 等） |
| 可取消变换 | `Transformable.ClearTransforms()` | `Motion.Scope` + `beginNav()` 令牌 |
| Screen 生命周期 | `osu.Game/Screens/OsuScreen.cs`、`ScreenStack.cs` | `render/cleanup` + `pageOut/enterPage` |
| RollingCounter / Combo / Rank | `osu.Game/Graphics/UserInterface/*` | `countTo()`、`[data-combo]`、`.rx-letter` |

完整对照与“采用/不采用”清单见 `docs/osu-lazer-ui-research.md` 第 3 节与第 7 节。

### 4.2 转场秩序（六步）

前景碎片退出 → 内容主体退出 → 背景主色位移 → 新页主视觉进入 → 小三角碎片错位进入 → 内容主体入场。方向表按页面语义区分：词书横推、计划/学习上浮、标签页轻推、返回反向；不存在全站统一左滑。转场帧见 `16-19-transition-*.png`，录屏见 `transition-home-dict.mp4`。

### 4.3 稳定性

- 同一时刻只允许一个有效转场任务：`beginNav()` 令牌，过期回调直接丢弃。
- 页面卸载时 `cleanup()` 取消动画作用域；动画不写学习成绩。
- 快速连点、动画中途切页、弹窗连续开关、后台返回均有防护。
- 实测 20 次连续切页：ghost 元素 0，激活屏 1 个。

---

## 五、交互反馈与结算

- 按钮：默认 / Hover（仅 `hover:hover` 精确指针）/ Press / Release / Disabled / Loading；Press 有压缩与位移，Release 快速恢复。证据：`39-press-fixed.png`、`43-47-press-*.png`、`button-feedback.mp4`。
- 正确：选项正确态、短促回弹、方向性粒子、Combo 增长、进度推进、音效、进入释义；录屏 `answer-combo.mp4`。
- 错误：选项左右位移、明确错误态、Combo 清零、真实记录、低沉音效，无夸张闪屏；截图 `41-wrong.png`，录屏 `wrong-and-combo.mp4`。
- Combo 读取 `session.combo` 真实值；错误后归零，连续答对恢复到 3（`42-combo3.png`）。
- 结算顺序：碎片展开 → 超大评级弹性进入 → FULL COMBO → 正确率/连击/分数 → PERFECT/GREAT/GOOD/MISS。
- 评级规则：97 S、98 S+、99 SS、100 SSS、追加挑战全对 101 SSS+；由真实答题记录计算，提示会扣分。
- 结算证据：`23-sss-reveal-240.png`、`24-sss-reveal-600.png`、`25-sss-fullcombo.png`、`40-result-final.png`（SSS / FULL COMBO / 100% / 10 / 1,000,000 / PERFECT 10）、`35-extra-result.png`（SSS+ / 1,010,000）、`result-reveal.mp4`。

---

## 六、状态分离、数据与兼容

- 页面状态、动画状态、学习业务状态、通知学习状态、弹窗状态、音效状态各自独立；动画只读业务状态。
- 快速连续点击、动画中切页、弹窗连开、组件卸载、后台返回均有保护；禁止强制刷新、禁止无管理定时器模拟生命周期。
- 持久化：答题 `save(true)` 同步落盘，`pagehide` / `visibilitychange` flush；实测答题后 202ms 刷新不丢。
- 导入/导出：完整还原 EXP、事件、进度、收藏、设置；旧 schema 迁移补齐字段并保留通知间隔。
- 通知学习不改 `mastery`、不改正式完成量，只写 `notifAttempts / notifCorrect / notifWrong` 与通知 EXP（每日上限 20）。
- 平台兼容：移动端 430×932 全页面走查；桌面端 1280×900 居中手机框渲染正常（`20-desktop-home.png`、`21-desktop-dict.png`）。

---

## 七、通知栏快速学习（第一核心功能）

已完成：

- 30 / 60 / 90 分钟预设与自定义间隔（1–360，分钟/小时单位），持久化后刷新仍生效。
- 生效时段、免打扰、稍后提醒、今日暂停、连续忽略自动降频/自动暂停。
- 候选优先级：正式队列尾部 → 到期复习 → 已学 → 全量；最近 6 条不重复。
- 通知答题：正确/错误反馈、释义、例句、AI 发音、下一词、过期态刷新。
- 独立记录：`notifHistory / notifStats / events(source=notification)`，不篡改正式完成量与掌握状态；可影响后续复习权重。
- 点按系统通知打开应用内答题卡；Service Worker `showNotification` 支持 `open / snooze` 两个动作。
- 实测：卡片生成、答对反馈、记录隔离、过期点击刷新、30 分钟间隔持久化、页面内调度均 PASS。

受平台限制：

- **系统托盘真实投递无法在 headless 环境验证**：headless 下 `document.visibilityState` 恒为 `visible`，`getNotifications()` Promise 挂起；代码路径已就绪（`nativeNotify()` → `registration.showNotification`），需在真实安装 PWA 的设备上人工验收。
- **页面完全关闭后的分钟级定时**：浏览器后台策略不允许网页保证分钟级唤醒；重新打开会立即补发。已在“我的 → 通知微学习”中明确提示。
- 不使用应用内弹窗假冒系统通知；页面可见时使用顶部通知条（Heads-up）作为前台形态。

---

## 八、16 项最终交付清单

| # | 交付物 | 状态 | 位置 / 说明 |
| --- | --- | --- | --- |
| 1 | 架构审计报告 | 已完成 | [tapin-architecture-audit.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/tapin-architecture-audit.md) |
| 2 | 重构决策报告 | 已完成 | [tapin-refactor-decision.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/tapin-refactor-decision.md) |
| 3 | osu! 源码研究报告 | 已完成 | [osu-lazer-ui-research.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/osu-lazer-ui-research.md)（源码路径 ↔ 机制 ↔ 移植结论） |
| 4 | 几何设计系统实现说明 | 已完成 | [tapin-geo-design-system.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/tapin-geo-design-system.md) + `js/geo.js` + `css/wf.css` |
| 5 | Motion System 实现说明 | 已完成 | [tapin-motion-system.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/tapin-motion-system.md) + `js/motion.js` |
| 6 | 各页面实际运行截图 | 已完成 | `artifacts/screens/01-14`（移动端全页面）、`20/21`（桌面端）、`30/36-47`（状态证据） |
| 7 | 页面转场录屏 | 已完成 | `artifacts/video/transition-home-dict.mp4`（60fps）+ `16-19-transition-*.png` 帧 |
| 8 | 按钮反馈录屏 | 已完成 | `artifacts/video/button-feedback.mp4`（导航、词书卡片、START、选项、下一步）+ `39/43-47` 截图 |
| 9 | 正确与错误答题录屏 | 已完成 | 正确：`answer-combo.mp4`；错误：`wrong-and-combo.mp4`；截图 `41-wrong.png` |
| 10 | Combo 连续增长录屏 | 已完成 | `wrong-and-combo.mp4`（错误归零 → 连对恢复到 3）+ `42-combo3.png` |
| 11 | 结算评级动画录屏 | 已完成 | `result-reveal.mp4` + `23-25`、`40`、`35` |
| 12 | 通知栏真实运行测试 | 部分完成 / 受平台限制 | 页面内卡片、答题、隔离、过期、30 分持久化 PASS；系统托盘投递需真机（第七节） |
| 13 | 数据迁移和持久化测试 | 已完成 | 导出/导入还原、旧 schema 迁移、202ms 刷新落盘、`pagehide` flush |
| 14 | 移动端和桌面端测试 | 已完成 | 430×932 全页面 + 1280×900 桌面框；`20/21` 截图 |
| 15 | 修改文件清单 | 已完成 | 见第九节 |
| 16 | 未完成项和平台限制说明 | 已完成 | 见第十节 |

---

## 九、修改文件清单

按模块（时间从新到旧）：

| 文件 | 改动 |
| --- | --- |
| `js/notify.js` | 过期/忽略态反馈与刷新修复；通知答题只写通知记录与通知 EXP |
| `js/screens-study.js` | 移除重复 FULL COMBO 标签；EXTRA 结算跳转绑定修复；释义唯一“下一步”入口与吸底 |
| `css/wf.css` | 白底深色文字覆盖修复；v4 几何碎片样式章节；组件 clip-path 统一 |
| `js/screens-profile.js` | AI 句内语法浮层（悬停/点按）、通知微学习设置 |
| `js/motion.js` | 重写：令牌、pageOut/enterPage、geoNudge、bindPress、reveal、countTo |
| `js/screens-home.js` | 几何首页、弹幕词、进度整合、START/计划/复习入口 |
| `js/geo.js` | 重写：确定性碎片生成、9 页 preset、视差、卸载 |
| `js/app.js` | 路由方向表、转场顺序、`startStudy` 复习兜底、前后台 flush |
| `index.html` | TAPIN 品牌、五栏导航、屏容器、动画属性 |
| `css/motion.css` | 按压、转场、Combo、评级等关键帧 |
| `data/*.js` | 词库、语法标注、词典数据 |
| `js/store.js` | 持久化、迁移、导出/导入、通知统计、结算 |
| `js/questions.js` | 题型与输入校验 |
| `js/grade.js` | 评级阈值与提示扣分 |
| `js/audio.js` / `js/fx.js` / `js/srs.js` / `js/util.js` | 音效、粒子、复习调度、工具函数 |
| `js/screens-dict.js` / `js/screens-stats.js` | 词书、词条详情、统计页几何化 |
| `sw.js` / `manifest.webmanifest` / `assets/icon.svg` | Service Worker（v21）、安装清单、图标改为 TAPIN |
| `js/ui.js` | 新增 `W.UI` 基础组件层（头部、分区、卡片、标签、统计、进度、评级、空态） |
| `css/tapin-tokens.css` / `css/tapin-screens.css` | 设计令牌；页面级新增样式（不覆盖既有组件） |
| `js/util.js` | 新增 `U.zhDef()` 中文释义词闸门 |
| `js/app.js` | 导航归属 `NAV_OF` / `data-navtab` |
| `js/store.js` | `cleanZh()` 拒绝纯拉丁、全角字母、纯数字与符号串 |
| `js/ai-seg.js` / `js/ai-grammar.js` | 助词读音、短语语法卡片、助词分区与中文释义优先 |
| `js/screens-dict.js` / `screens-kb.js` / `screens-exam.js` / `screens-study.js` / `screens-ai.js` | 释义展示统一走 `zhDef`，中文界面不显示英文释义 |
| `docs/*.md` | 审计、决策、osu! 研究、几何、Motion、本报告 |

> 工作区不是 git 仓库（`git status` exit 128），清单按文件修改时间与改动内容整理。

---

## 十、未完成项与平台限制

| 项 | 状态 | 说明 |
| --- | --- | --- |
| 系统托盘真实通知投递 | 受平台限制 | headless 无法验证；代码路径已实现，需真机安装 PWA 人工验收 |
| 页面关闭后的分钟级定时 | 受平台限制 | 浏览器后台策略限制；重新打开立即补发，UI 已说明 |
| 通知操作按钮（open/snooze）点击回调 | 部分完成 | `notificationclick` 已处理；真机托盘点击未验证 |
| 桌面端独立宽屏布局 | 部分完成 | 目前 1280×900 使用居中手机框，未做多栏桌面重排 |
| 词书详情“开始学习”直达 | 未完成 | 入口仍为首页 START 与底部学习；非本轮追加要求 |
| 真机 iOS/Android 安装测试 | 未完成 | 当前为 Chrome 移动模拟 + 桌面真实渲染 |

---

## 十一、复验方式

```bash
# 本地静态服务（工作区根目录）
python -m http.server 8123 --bind 127.0.0.1

# 语法检查
node --check js/*.js
```

- 移动端：Chrome DevTools 设备模拟 430×932，访问 `http://127.0.0.1:8123/index.html`
- 桌面端：1280×900 窗口访问同一地址
- 录屏文件：`artifacts/video/`；截图：`artifacts/screens/`
- 报告：`docs/tapin-architecture-audit.md`、`docs/tapin-refactor-decision.md`、`docs/osu-lazer-ui-research.md`、`docs/tapin-geo-design-system.md`、`docs/tapin-motion-system.md`、本文件

# 阶段 4 原计划兼容性报告（C4.2）

> 性质：阶段 4 追加规范 §2 与 §8 要求的兼容性报告。
> 日期：2026-11-21
> 结论先行：**C4 只加表现层基础设施与页面迁移，不新增/删除业务功能，不改评分、SRS、题型、结算、词库字段。**
> 依据负责人裁决：并入（领域补充并入 4.4）、原计划优先、按计划决定占位/带功能、两份动效文档对齐合并。

---

## 1. 本次裁决的落地

| 裁决 | 落地位置 | 结果 |
|---|---|---|
| `pickExtraWord` 与 `recommend` 并入 4.4 | [TAPIN_PAGE_MAP.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/TAPIN_PAGE_MAP.md) §4 | 不单列 4.4b；随 EXTRA/计划页交付；先补契约向量 |
| 旧应用 19 页迁移按原计划优先 | 同上 §3 | P0 → P1 → P2 分批；不一次全迁 |
| 通知栏“占位或带功能”按原计划判定 | 同上 §2 P-12、§3 B2 | C4 只做表现层占位；调度/推送属 O4 |
| 两份动效文档对齐合并 | [TAPIN_MOTION_SPEC.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/TAPIN_MOTION_SPEC.md) §11 | 旧文档保留；Token 成为唯一执行口径 |

---

## 2. 原计划继承清单（不因 C4 消失）

以下任务继续有效，C4 完成不代表其完成：

| 原计划/新工程阶段 | 事项 | C4 关系 |
|---|---|---|
| O4 / C5 | 通知栏快速学习：调度、系统通知、后台任务、权限、降级 | C4 只交付铃铛/抽屉/浮卡的**表现层占位** |
| O5 / C5 | 音效平台、动效平台适配、系统级视觉设置 | C4 只定义规则与 Token；播放器不在 C4 |
| 阶段 5 | 平台适配层（通知、存储、后台、权限） | C4 不碰平台 API |
| 阶段 6 | AI Provider 抽象、结构化校验、知识库出题 | C4 的 AI 页只用现有本地语料；KB 页占位 |
| 阶段 7 | 账号与跨设备同步 | C4 不引入后端依赖 |
| 原 Phase 6 | 测试与发布：E2E、性能、发布 | C4.5 只做阶段验收，不等于发布验收 |
| 长期 | Android 契约（TD-08，U-10 已完成）、性能优化、无障碍 | 性能与无障碍继续挂账 |

---

## 3. 功能不增删声明

### 3.1 不删除

- 旧应用 19 个 screen 级视图在 C4 期间保留，作为行为基线与回退。
- 现有 4 条新路由（`/overview`、`/review`、`/dictionary`、`/status`）继续可用；`/overview` 改为兼容重定向，不返回 404。
- 既有领域模块、契约、测试、ADR、CHANGELOG、技术债台账不删除。

### 3.2 不新增（业务）

C4 不新增：新题型、新评级、新 SRS 规则、新统计口径、新词库字段、新学习流程、新 AI 能力、新账号功能、新通知业务。

允许新增（表现层）：Token、页面骨架、组件、列表管线、覆盖层状态机、动效编排、占位页外壳。新增项必须登记在 [TAPIN_COMPONENT_CONTRACT.md](file:///F:/Documents/Trae-CN/temp_20261119_02/docs/phase4/TAPIN_COMPONENT_CONTRACT.md) C-75~C-85。

### 3.3 不修改

| 冻结项 | 位置 | C4 约束 |
|---|---|---|
| 评分/评级 | `app/src/domain/scoring/index.ts` | 不改阈值、不改 tone、不重算 |
| SRS | `app/src/domain/srs/index.ts` | 不改调度规则 |
| 题型 | `app/src/domain/questions/index.ts` | 不增删题型 |
| 计划 | `app/src/domain/schedule/index.ts` | 只新增 `recommend` 迁入 |
| 结算 | `app/src/domain/settle/index.ts` | 不改加权与提示系数 |
| 域契约 v1 | `app/contracts/domain-contract.v1.json` | 仅按 ADR-0003 升版并保留旧向量 |
| 复习进度策略 | `app/src/domain/review/progress-policy.ts` | 不改 |

---

## 4. 冲突与处置

| 编号 | 冲突 | 处置 | 状态 |
|---|---|---|---|
| X-01 | 原 Phase 4=通知栏，当前阶段 4=表现层 | 文档统一 `O4` / `C4` 前缀；台账分列 | 已处置 |
| X-02 | 旧原型写导航高 66px，Token 为 68px | **68px 为唯一值**；原型文字待后续同步，不改 Token | 已处置 |
| X-03 | 旧动效文档 230/90/240ms 与新系统 dur 1–6 并存 | 统一映射到 90/240/360/520/760；旧值退役 | 已处置 |
| X-04 | 旧曲线 8 个 vs 新系统 4 个 | 统一 4 条 Token；旧名映射（见动效规范 §1.3） | 已处置 |
| X-05 | osu 8 档评级 vs TAPIN 13 档 | 评级只认 TAPIN 域层；osu 仅作视觉参考 | 已处置 |
| X-06 | 新应用仅 4 路由 vs 旧应用 19 页 | 4 条保留；逐页新增；未迁移不计完成 | 已处置 |
| X-07 | 通知栏标注 P0，但业务属 O4 | C4 做表现层占位；不写调度；台账标注“占位不计完成” | 已处置（负责人裁决） |
| X-08 | ADR-0003 两项领域迁移无归属 | 并入 4.4，跟随 EXTRA/计划页；不单列子阶段 | 已处置（负责人裁决） |
| X-09 | `docs/tapin-motion-system.md` 与 `docs/design-system/MOTION_SYSTEM.md` 并存 | 对齐合并为本文件；旧文档保留不回写 | 已处置（负责人裁决） |
| X-10 | 旧应用 `js/` 与新应用 `app/` 双栈 | C4 只改 `app/`；旧栈冻结；验收通过后再议退役 | 已处置 |

---

## 5. 影响范围

| 模块 | 影响 | 风险 | 缓解 |
|---|---|---|---|
| `app/src/presentation` | 新增页面/组件/动效 | 中 | 分批 + 逐页对照 |
| `app/src/app`（路由） | 新增路由、重定向 | 低 | 保留旧路径 |
| `app/src/styles` | 迁入 Token、新增 4 个语义变量 | 低 | 只引用，不改值 |
| `app/src/domain` | 仅新增 `pickExtraWord`、`recommend` | 中 | 先契约向量，后迁移 |
| `app/contracts` | v1 升版 | 中 | 保留旧向量与兼容测试 |
| 旧应用 `js/`、`css/` | 不改 | 低 | 冻结 |
| 测试 | 新增组件/页面测试 | 中 | 不降低现有 67/67 |

---

## 6. 未完成任务台账（C4 结束时必须仍然可见）

| 编号 | 事项 | 新归属 | C4 后状态 |
|---|---|---|---|
| U-01 | 15 个旧页迁移 | C4.4 | 按批次完成；未完成项单列 |
| U-02 | 设计系统在新栈落地 | C4.3 | 完成基础设施 |
| U-03 | `pickExtraWord` | 4.4（并入） | 已完成（2026-11-21，见 U-12） |
| U-04 | `recommend` | 4.4（并入） | **已完成（2026-11-22）**：六维模型迁入 `domain/schedule/recommend.ts`，追加 `schedule.recommend` 契约向量（split / forecast / pick），计划页接入「今日推荐」；见 §6.13 |
| U-05 | 通知平台适配器 | O4/C5 | **已完成（2026-11-21）**：前台调度、系统通知、SW 点击回传与站内降级全部落地；后台定时受浏览器限制并如实展示。见 §6.4 |
| U-06 | 音效/动效平台适配 | O5/C5 | **已完成（2026-11-22）**：音效平台适配器与页面接线完成，动效平台沿用既有运行时；见 §6.5 |
| U-07 | AI Provider | 阶段 6 | **已完成（2026-11-22）**：见 §6.7 |
| U-08 | 账号与同步 | 阶段 7 | **已完成（2026-11-22）**：本地档案真实可用，登录/同步显式未启用；见 §6.9 |
| U-09 | 知识库出题 | 阶段 6 | **已完成（2026-11-22）**：见 §6.8 |
| U-10 | Android 契约 | 长期 | **已完成（2026-11-22）**：`Srs.kt` 按契约对齐，新增读取 `app/contracts/domain-contract.v1.json` 的 JUnit 契约测试，12 用例真实编译运行通过；见 §6.12 |
| U-11 | 全站 E2E/性能/回归 | C4.5 + 阶段 6 | **已完成（2026-11-22）**：E2E 8/8、Vitest 47 文件 / 287 用例、`tsc` 0 错误；见 §6.10 |

### 6.1 负责人挂起项（2026-11-21 裁决：挂起并继续后续批次）

| 编号 | 事项 | 现状 | 恢复条件 |
|---|---|---|---|
| U-12 | P-10 EXTRA STAGE 与 D-01 `pickExtraWord` | **已解冻并完成（2026-11-21）**：`pickExtraWord` 已补契约向量并迁入 `domain/scoring`；新增 `/extra/:id` 页面、`prepareExtra` / `submitExtra` 服务与结算页入口；答对突破 101% / SSS+ | 已解除挂起（验证证据见 §6.2） |
| U-13 | leech 反复失败词处置（F-305/F-301） | **已完成（2026-11-21，自动降级调度）**：连续错 4 次或累计错 8 次触发，掌握度封顶 45、mastered 回落 learning、强制 1 天间隔、薄弱队列优先 | 已解除挂起（证据见 §6.3） |
| U-14 | 音节级发音评分（F-502 扩展） | **已完成（2026-11-21，整句跟读匹配）**：新增浏览器识别适配层，词条页「跟读例句」展示识别文本与相似度；明确标注不含音素评分，不支持时降级说明 | 已解除挂起（证据见 §6.3） |
| U-15 | 掌握度阶段粒度（F-305） | **已完成（2026-11-21，三态+间隔天数）**：保留 new / learning / mastered，复习队列与词条页展示 intervalDays | 已解除挂起（证据见 §6.3） |
| U-16 | 导入合并模式（F-108） | **已完成（2026-11-21，覆盖+合并双模式）**：`restore(payload, mode)`；合并按主键保留较新学习记录、事件去重、设置按 updatedAt 取舍 | 已解除挂起（证据见 §6.3） |

U-13~U-16 已按产品确认的路径实现并验收，不再挂起；B6 仍然成立。

### 6.2 U-12 验收证据（2026-11-21）

- 域层：`domain-contract.v1.json` 新增 `scoring.pickExtraWord` 8 条向量（版本仍为 1，只增不改）；`domain/contracts.test.ts` 通过。
- 服务：`review.test.ts` 新增 4 个集成用例（满分准备与答对突破、答错保留正式分、放弃按跳过、关闭开关无资格）；全量 Vitest 179/179 通过。
- 构建：`npx tsc --noEmit` 0 错误；`npm run build` 成功。
- 浏览器：真实 Dexie 流程 `100% SSS → 挑战 EXTRA → 输入 いく → 101% SSS+`；回访结算页显示「追加题通过 · 已突破至 101% SSS+」；无 console error。验收用临时造数页已删除，验收会话与结算已清理。

### 6.3 U-13~U-16 验收证据（2026-11-21）

- 决策：U-13 自动降级调度；U-14 整句跟读匹配；U-15 三态+间隔天数；U-16 覆盖+合并双模式。
- U-13：`progress-policy` 新增 `LEECH_WRONG_STREAK=4` / `LEECH_WRONG_TOTAL=8` / `LEECH_RECOVER_STREAK=3` / 掌握度上限 45；`srs.schedule` 对 leech 强制 1 天、`reviewWeight` +80；薄弱队列包含 leech 并优先排序。域层与复习集成测试通过；浏览器确认掌握度 90 的顽固词出现在「薄弱强化」并显示「顽固词」「间隔 1 天」。
- U-14：新增 `infrastructure/speech/recognition.ts`（能力检测、语言映射、文本归一化、编辑距离相似度），词条页新增「跟读例句」与结果面板，明确提示“仅比对识别文本，不评价音节、音素或语调”；不支持或识别失败时给出说明且不影响页面。4 个适配层测试与词条页测试通过；headless 浏览器无麦克风，仅确认入口可用、页面无错误。
- U-15：`ReviewWordSummary` 增加 `intervalDays` / `leech`，复习队列展示间隔与顽固词标记；词条页保留原有间隔展示。页面测试与浏览器验收通过。
- U-16：`restoreBackup(db, payload, mode, now)` 支持 `overwrite` / `merge`；合并时进度按最近学习时间保留、会话/结算按时间保留、事件按 id 去重、设置按 updatedAt 取舍、词条按主键更新；设置页导入对话框提供「覆盖导入」「合并导入」。迁移测试 10/10、设置页测试 6/6 通过。
- 回归：`npx tsc --noEmit` 0 错误；全量 Vitest 33 文件 / 192 用例通过；`npm run build` 成功。验收造数页已删除，临时进度已清理。

### 6.4 O4 通知栏平台化验收证据（2026-11-21）

- 域层：新增 `domain/notification`，单源实现时段（含跨午夜）、间隔、免打扰、今日暂停、稍后提醒、连续忽略降频（1x/2x/3x）与恢复；9 个纯函数用例通过。
- 服务：新增 `application/contracts/notification.ts` 与 `infrastructure/local/notification.ts`；真实组题（四选一、非听力）、作答落库（`notifStats/notifHistory/progress.notif*`、`events(source:'notification')`、每日 EXP 上限 20）、历史与健康检查；6 个 Dexie 集成用例通过。
- 运行时：`NotificationRuntimeProvider` 在应用存活时每 15 秒 tick，浮卡 9 秒超时计入忽略；系统通知仅在标签页隐藏且权限已授权时经平台服务投递；SW 仅处理通知点击回传，不注册定时任务。
- 平台：`capability` 增加 `background=false` 与真实 Service Worker 注册检测；权限拒绝/不支持时明确降级到站内浮卡与抽屉。
- 页面：通知中心与抽屉展示真实题目、正误反馈、今日统计与历史；首页入口与设置页读取真实状态；所有“尚未开放/O4 接入”文案已移除或改为浏览器限制说明。
- 浏览器：`/notifications` 生成真实题目并作答，显示“✓ 正确”与今日统计 1/1/100%；首页铃铛打开抽屉，显示“系统通知 API / 后台定时 不支持（浏览器限制）/ 页面关闭后不会继续定时”，无白屏与 console error。
- 回归：`npx tsc --noEmit` 0 错误；全量 Vitest 35 文件 / 209 用例通过；`npm run build` 成功（`dist/sw.js` 已产出）。

### 6.5 U-06 音效/动效平台验收证据（2026-11-22）

- 契约：新增 `application/contracts/audio.ts`，`AudioService` 暴露 `configure / unlock / play / haptic / status / health`；设置项 `enabled / volume / combo / result / haptic` 与 `AppSettings.sfx` 同构。
- 适配器：新增 `infrastructure/local/audio.ts`，用 Web Audio 实时合成 8 种语义音效（`tap / combo / wrong / fullCombo / extra / settle / achievement / notif`），无音频文件依赖；支持音量即时生效、音效总开关、分组开关（combo / result）、节流（40–900ms）、最多 16 voices、首次交互自动解锁。环境不支持 `AudioContext` 时 `supported=false`，`play` 静默 no-op，健康检查如实报 `unavailable`。触感经 `navigator.vibrate`，受 `enabled + haptic` 双开关控制，失败不影响音效与答题。
- 注入与接线：`createLocalServices` 注册 `audio`；`useSfx` 基于可选服务上下文，缺失时不崩溃；Shell 统一代理全局点击音（按钮 / 链接 / `role="switch"` / `role="button"`，答题选项以 `data-sfx="none"` 退出避免叠音）；SessionRunner 播放正误音与触感；ResultPanel 播放进入结算音（全连 / 普通）与 100% 成就音；ExtraPage 播放启动音与提交反馈；NotificationRuntime 播放推送与新题音；SettingsPage 提供真实试听与能力说明；StatusPage 新增「音效平台」健康检查行。
- 动效平台：确认已由 `presentation/motion/runtime.ts`（`setMotionPreference` / `useMotionAttribute`）、`presentation/motion/result.ts`（结算时间轴与数字滚动）及 `data-motion` CSS Token 承载，设置页动效强度写回 `storage.patchSettings`；本轮不重复实现。
- 单测：新增 `infrastructure/local/audio.test.ts` 6 用例（不支持静默降级、懒创建上下文 / 解锁 / 音量即时生效、关闭不创建上下文、分组开关、40ms 节流、触感双开关）全部通过。
- 回归：`npx tsc --noEmit` 0 错误；全量 Vitest 36 文件 / 215 用例通过（同时修正 `PlanPage.test.tsx` 在全量并行下的同步断言时序，改为等待异步数据）；`npm run build` 成功（`dist/assets/index-DN0ZqWWW.js` 524.66 kB、CSS 87.63 kB）。
- 浏览器：设置页「声音与音效 → 试听 → 播放」可点击，点击后页面完整、无错误提示、控制台为空；`/status` 的「音效平台」显示「正常」，详情为「Web Audio 合成音效；等待首次交互解锁；无音频文件依赖」；`/notifications` 生成真实题目并作答后显示「✓ 正确」，今日统计与历史同步，控制台无报错。headless 环境无法听声，本轮只验证能力状态与交互不被阻塞。

### 6.6 阶段 5 收口核对（2026-11-22）

| 阶段 5 交付项 | 实现位置 | 验收证据 | 结论 |
|---|---|---|---|
| 通知域层调度（时段/间隔/免打扰/暂停/忽略降频） | `app/src/domain/notification/**` | `notification` 单测含调度、暂停恢复、忽略计数 | 完成 |
| 通知服务（真实组题、作答落库、历史统计、权限） | `application/contracts/notification.ts`、`infrastructure/local/notification.ts` | 通知服务 6 用例；通知中心页 4 用例 | 完成 |
| 全局运行时（前台 tick、浮卡、未读铃铛） | `presentation/components/notifications/**` | Overview 4 用例；浏览器真实生成/作答通过 | 完成 |
| 系统通知与 SW 点击回传（无后台定时） | `app/public/sw.js`、`app/src/main.tsx` 注册 | `npm run build` 产出 `dist/sw.js`；能力页如实标注后台限制 | 完成 |
| 音效平台适配器（8 语义音效、开关/音量/分组/触感/节流/解锁/降级） | `application/contracts/audio.ts`、`infrastructure/local/audio.ts` | `audio` 6 用例；设置页试听与 `/status` 音效健康行浏览器通过 | 完成 |
| 动效平台（动效偏好、结算时间轴、CSS Token） | `presentation/motion/**`、`app/src/styles/**` | 设置页动效开关写回；`data-motion` 全局生效 | 完成 |
| 阶段 5 集中回归 | — | 平台相关 6 文件 / 30 用例通过；全量 36 文件 / 215 用例通过；`tsc` 0 错误；`build` 成功 | 完成 |

**结论**：阶段 5（平台层）U-05、U-06 均已完成，平台能力边界如实展示，无伪造后台任务或伪造音频实现，可进入阶段 6（AI 层）。

### 6.7 U-07 AI Provider 验收证据（2026-11-22）

- 契约：`application/contracts/ai.ts` 定义 `AiMode / AiProviderId / AiStatus` 与解析服务；状态含 `enabled / configured / provider / providerLabel / model / mode / capabilities / reason / usage`，未配置时 `mode=disabled`，不伪装可用。
- 领域校验：`domain/ai/index.ts` 对模型输出做结构化校验与 JSON 提取，非法结构返回 `AI_BAD_RESPONSE`，不做猜测性修复。
- Provider：`infrastructure/ai/provider.ts` 仅允许同源 `/api/...` 代理；支持超时、重试、10 分钟缓存、用量统计；错误码覆盖 `AI_NOT_CONFIGURED / AI_PROXY_REQUIRED / AI_TIMEOUT / AI_RATE_LIMITED / AI_UPSTREAM_ERROR / AI_NETWORK / AI_BAD_RESPONSE`。
- 本地编排：`infrastructure/local/ai.ts` 在未配置或代理缺失时如实降级，AI 训练页显示未配置；模型密钥只保存在代理服务端，前端不持有。
- 页面：设置页新增「AI 解析」组（启用、代理地址、模型名称）；状态页与 AI 训练页读取真实 `AiStatus`。
- 测试：新增 3 个测试文件 / 21 用例（领域校验、Provider、编排降级）通过；`npx tsc --noEmit` 0 错误。

### 6.8 U-09 知识库出题迁移验收证据（2026-11-22）

- 数据迁移：Dexie `DB_SCHEMA_VERSION=2`，新增 `kbMaterials / kbItems / kbQuestions / kbTasks / kbSynState`；打开 v1 库时从 `state.kb` 拆分，`state.kb` 保留为权威备份；选项少于 3 个或答案不在选项中的题目被丢弃，拆分报告写入 `meta.kbSplit`。
- 领域规则：`domain/kb/index.ts` 复刻旧 `js/kb-gen.js` 的 11 种题型与确定性 hash/洗牌；仅 `verified` 条目出题；干扰项不足时跳过，不编造选项；单条 ≤12 题、全局 ≤400 题。
- 服务：`application/contracts/kb.ts` + `infrastructure/local/kb.ts` 提供 `list / detail / generate / quiz / answer / synQuiz / synAnswer / stats / health`；作答统计写入 `kbSynState.quizStats`；近义词题复用旧 `WF.Syn` 语料，旧运行时不加载时返回空测验与 `KB_SYN_UNAVAILABLE`，不伪造题目。
- 页面：`/kb`、`/kb/:itemId`、`/kb/quiz`、`/kb/syn-quiz` 已替换为真实页面；`routes.ts` 移除 KB 的 B5 pending 标记，`/exam` 仍是唯一待开放页。
- 测试：新增 4 个测试文件 / 33 用例（领域出题、本地服务、v1→v2 升级、四个页面）通过；全量 Vitest 43 文件 / 265 用例通过；`npm run build` 成功。
- 浏览器（hash 路由）：`/#/kb` 显示真实统计、筛选与显式空状态（本地库 KB 表为空，`kbSynState` 已初始化），`/#/kb/quiz` 显示「当前没有可用的知识库题目」引导；两页均无 console/pageerror。直接访问 `/kb` 会被 HashRouter 按既有约定重定向到首页，不属于知识库缺陷。
- 范围说明：新 KB 表暂未纳入旧备份导出；跨设备同步仍属阶段 7（U-08）。

### 6.9 U-08 账号与跨设备同步验收证据（2026-11-22）

- 昵称单一来源：新增 `domain/account/index.ts`（`ACCOUNT_NAME_MAX=20`、空白/超长校验、默认昵称回退）；`settings.profile.name` 是昵称唯一可信来源，`stats.profile()` 与本地账号档案共用该值，不再存在第二份昵称。
- 本地档案：`infrastructure/local/account.ts` 的 `profile / rename / health` 已可用；身份标识（id、createdAt）持久化在 `tapin.account.v1`，旧版该键内的 `displayName` 被忽略，避免历史双来源覆盖；昵称改名经 `storage.patchSettings` 写回设置表。
- 诚实边界：`signIn` 对空凭据返回 `INVALID_CREDENTIALS`，其余情况返回 `LOCAL_ONLY`（“当前为本地模式，账号登录尚未启用”）；`sync.status()` 返回 `configured:false / pendingWrites:0 / lastSyncAt:null` 与原因；`push / pull` 返回 `SYNC_NOT_CONFIGURED`，不伪造成功。
- 页面：设置页新增「跨设备同步」分区，展示同步状态、待同步写入、上次同步与限制说明；账号区展示本地档案标识与「登录 / 注册：未启用」；「我的」与统计页移除“O4 阶段接入通知”的过时文案，改为当前前台调度 + 系统通知的真实边界。
- 跨设备迁移：继续使用「设置 → 数据管理 → 导出整包 / 恢复整包」；学习记录、会话、结算、事件、自定义词、词库与设置可迁移，设置状态中的原始知识库快照随包备份，拆分后的 KB 表暂未纳入——已在设置页与文档中明示。
- 测试：新增 `domain/account/account.test.ts`、`infrastructure/local/account.test.ts`、`infrastructure/local/sync.test.ts`；覆盖昵称校验、单一来源、旧数据忽略、localStorage 不可用/损坏、设置写失败、`LOCAL_ONLY`、同步未配置。全量 Vitest 46 文件 / 279 用例通过；`npx tsc --noEmit` 0 错误；`npm run build` 成功。
- 浏览器（hash 路由）：`/#/settings` 显示本地档案、未启用登录与未配置同步，昵称改名后「我的」页同步显示新昵称；两页无 console/pageerror。

### 6.10 U-11 全站 E2E / 性能 / 回归门禁验收证据（2026-11-22）

- 测试基座：新增 `app/playwright.config.ts` 与 `app/e2e/*.spec.ts`；使用本机 Edge（`channel: 'msedge'`，不额外下载浏览器）、390×844 视口、单 worker、`retries: 0`；`webServer` 先执行 `npm run build`（含 `tsc --noEmit`）再以 `vite preview --port 4173` 提供生产构建；浏览器入口统一为 `/#/...`，首次启动真实装载 666 个 JLPT N5 词。
- E2E 用例（8/8 通过，全部无 console error / pageerror）：
  - 学习闭环：首页「开始学习」→ 新词会话 10 题作答 → 结算等级（13 档真实取值）/最大连击/获得经验 → 统计页今日 10 题 → 我的页 10 已学单词。
  - 复习恢复：空复习态 → 作答 1 题后离开 → 复习页显示「未完成会话 1 / 10」→「继续作答」回到第 2 题 → 完成结算 → 未完成会话消失。
  - 词书与词条：`/dictionary` → JLPT N5（共 666 词）→ `ja-taberu`（食べる / たべる / 释义 / 例句 / 掌握度 / 词条 ID）。
  - 知识库：空状态不伪造题目，规则出题提示「没有可出题的已验证条目」；知识库测验显式空态；近义辨析从词库编辑语料真实生成 6 题并作答。
  - 设置：本地模式、登录未启用、同步未配置如实展示；昵称改名真实写入并跨重新加载持久化，「我的」页同步显示。
  - 通知中心：能力区如实展示「后台定时：不支持（浏览器限制）」；「立即来一条」生成真实题目，作答后浮卡/历史/今日统计（作答 1、涉及词数 1）写入真实数据。
  - JLPT 专项：真实派生统计、等级筛选与可作答练习（B5 新增用例）。
  - 性能基线：采集首屏可用时间、5 条路由切换耗时与资源传输量，并设置宽松上限拦截明显退化。
- 性能基线（本机 Edge + 生产构建 + 本地预览，非网络 benchmark）：`PERF_BOOT_MS=5305`；`PERF_ROUTES_MS`：词书 166ms、复习 109ms、计划 117ms、设置 129ms、通知 75ms；`PERF_METRICS`：DOMContentLoaded 100ms、load 101ms、资源 40 个、transfer 6947KB、decoded 21105KB（旧应用 38 个 legacy 脚本约 20MB 为已知首屏瓶颈，优化挂账）。同机多次运行存在正常波动，数字仅用于回归对比。
- 回归门禁（2026-11-22 复验，含 U-10 / U-04 改动后）：`npx playwright test` 8 passed（8 个 spec，约 1.0m，退出码 0）；`npx vitest run` 48 文件 / 302 用例通过（含 `domain/contracts.test.ts` 12 用例）；`npx tsc --noEmit` 0 错误；`npm run build` 成功（仅 chunk >500kB 警告，未新增回退）。
- 顺带修正：`app/index.html` 标题改为「TAPIN · 本地优先语言学习」，补充内联 SVG favicon 消除 `/favicon.ico` 404；`.gitignore` 忽略 `test-results/`、`playwright-report/`；`package.json` 新增 `e2e` 脚本。
- 测试限制：headless 环境无法验证实际听感，音效仅验证开关与不阻断答题；后台定时受浏览器限制，以页面明示为准；E2E 依赖本机 Edge，CI 需预装或改用 Playwright 浏览器；性能数字只用于同机回归对比。

### 6.11 B5 JLPT 专项页（P-17）验收证据（2026-11-22）

- 路由：`/exam` 由 `PendingPage` 改为真实 [ExamPage.tsx](file:///F:/Documents/Trae-CN/temp_20261119_02/app/src/presentation/pages/ExamPage.tsx)；`routes.ts` 移除 `pending/batch` 标记，`PendingPage` 及其测试已删除，全站占位页清零。
- 数据来源（只读，不新增 Dexie 表、不迁移）：
  - 旧应用经 legacy manifest 装载的 `data/jlpt-exam.js`（`window.WF.JLPT_EXAM`）：`meta`（许可策略/免责声明）、`stats.totals/byLevel/byType`、`materials`、`sources`、`grammar.links/candidates`。
  - `WF.Store.examWords({ lang: 'ja' })`：真实考试关联词条与 `exam.levels/types/count`，按频次排序。
- 服务与领域：新增契约 [exam.ts](file:///F:/Documents/Trae-CN/temp_20261119_02/app/src/application/contracts/exam.ts)、领域规则 [exam.ts](file:///F:/Documents/Trae-CN/temp_20261119_02/app/src/domain/exam.ts)、本地适配器 [exam.ts](file:///F:/Documents/Trae-CN/temp_20261119_02/app/src/infrastructure/local/exam.ts)，注册为 `services.exam`；页面仅依赖契约。
- 页面能力：
  - 概览：派生题目 433、考试关联词条 2,456、已采集资料 70、语法事实 37，五个等级题量分布与题型分布，许可策略与“不展示受版权保护原文”的说明。
  - 高频词：按等级/题型/关键词筛选，展示真实词形、读音、释义、题型与频次，可进入词条详情。
  - 语法：合并 19 条已关联语法与 46 条候选，标注审核状态与等级；来源：70 份材料，按真实 `status` 统计为已解析 20 / 待 OCR 35 / 参考 15，展示结构化许可名称与字节数。
  - 专项练习：从所选等级的高频词中取前 120 词，用唯一题型引擎 `domain/questions` 即时生成 `meaning/reverse/cloze` 四选一（要求 4 个选项、无音频依赖、有答案 id），默认 10 题；逐题判分、结果统计与正确率；页面明示“不写入正式掌握度与复习排期”。语料缺失或等级词条不足时返回 `EXAM_CORPUS_MISSING` / `EXAM_PRACTICE_EMPTY`，不伪造题目。
- 数据边界修正：真实 `sources[].license` 是结构化对象（`name/type/usage/redistributeText`），契约与页面按对象渲染，避免把对象当字符串导致的整页渲染失败。
- 测试：
  - 新增 `domain/exam.test.ts`（3 用例）与 `infrastructure/local/exam.test.ts`（7 用例，覆盖概览、筛选、语法、来源、练习四选一与两个错误码，假 WF 的 `db()` 一旦被访问即抛错以证明只读）。
  - 新增 `e2e/exam.spec.ts`：真实统计数字 → 等级分布 → 高频词筛选 → 专项练习作答至结果 → 语法/来源 → 设置页入口，无 console error / pageerror。
  - 全量门禁：`npx tsc --noEmit` 0 错误；`npx vitest run` 47 文件 / 287 用例通过；`npm run build` 成功；`npx playwright test` 8/8 通过。
- 未纳入：不展示任何受版权保护的题干原文；专项练习不计入正式学习统计、掌握度与 SRS；U-10 已完成，见 §6.12。

### 6.12 U-10 Android 契约测试验收证据（2026-11-22）

- 契约来源：`app/contracts/domain-contract.v1.json`（v1，未改动、未升版），Android 测试直接读取该文件，不再靠注释人工同步。
- 规则对齐（Android 为漂移方，Web 为权威）：
  - `Srs.kt`：掌握度上限 80→85、连击阈值 2；答对增量改为 新词 +18 / 复习 +10 / 用提示 +4，答错 −8，跳过 0；状态按 `new→learning→mastered`（不回退）；新增 `applyNotif`，通知栏作答只累计通知侧证据，不再用 0.25 权重推动正式掌握度。
  - 复习间隔改为契约 `srs.schedule`：掌握度阶梯 `<25→1 / <45→2 / <65→4 / <82→7 / else 14`，答错且掌握度 <60 减 1 天（下限 1），连击 ≥3 加 2 天。
  - `Grade.extraEligible` 新增 `extraStageEnabled` 门禁参数（默认开启，与契约 `scoring.extraEligible` 的 disabled 向量一致）。
  - 新增 `Settle.kt`：结算经验 = `round(正式分 × 1.2) + (Full Combo ? 50 : 0)`；EXTRA 通关改为 +1 分（上限 101），修正原先“固定 101”导致 99.5→100.5 向量不通过的问题。
  - 调用点：`WordRepository.answer` 增加 `isNew`（会话 kinds 提供）并按 `mastery/formalWrong/streak` 计算到期；`answerNotif` 不再改掌握度；`submitExtra` 经验 100→60 与 Web 一致。
- 测试：新增 `android/app/src/test/java/com/wordflow/app/core/DomainContractTest.kt`（12 用例），覆盖评分阈值与 13 档边界、`gradeFor`、加权正确率 6 向量、EXTRA 资格 5 向量、复习间隔 10 向量、掌握度常量与演进、通知栏不改掌握度、结算加成 4 向量、EXTRA 最终分 5 向量、契约版本信息；`app/build.gradle.kts` 增加 `junit:junit:4.13.2` 与 `org.json:json:20240303` 测试依赖。
- 真实执行：本机无 Android SDK / Gradle Wrapper，使用 Maven Central 的 `kotlin-compiler-embeddable 2.0.20` + JUnit 4 在 JDK 21 上编译 `Grade.kt`/`Srs.kt`/`Settle.kt`/`DomainContractTest.kt` 并运行，结果 `OK (12 tests)`；工作目录为 `android/app`，测试通过向上查找定位仓库根目录的契约文件。有 SDK 的环境可直接执行 `gradlew :app:testDebugUnitTest`。
- 已知剩余差异（不在契约 v1 冻结的评分/SRS/结算向量内，继续挂账）：leech 反复失败降级、逐题经验（`mastery.exp`）、EXTRA 单词掌握度 +3、`pickExtraWord` 仍为仓库内实现。

### 6.13 U-04 recommend 六维模型迁入与计划页接入（2026-11-22）

- 领域层：新增 [recommend.ts](file:///F:/Documents/Trae-CN/temp_20261119_02/app/src/domain/schedule/recommend.ts)，按 `js/recommend.js` 原样迁入六维上下文、候选池、`splitFor`、`forecast`、15 类提案、主题与缺失主题；不访问 Dexie / 旧运行时，数据由 `RecommendSource` 注入。旧 `js/recommend.js` 保持零改动，作为行为基线。
- 契约：`app/contracts/domain-contract.v1.json` 追加 `schedule.recommend`（`split` 5 向量、`forecast` 2 向量、`pick` 1 向量），版本仍为 v1；仅在文件末尾新增键，未改动既有评分 / SRS / 掌握度 / 结算向量，符合 ADR-0003「只增不改」。
- 测试：新增 `domain/schedule/recommend.test.ts`（11 用例）覆盖上下文计数、空事件不伪造、`splitFor` 可用量回填、冷启动与情绪预测、只复习不混新词、排除列表、提案清单与知识库可选提案、`recommendMain` 一致性、专题词表与缺失主题；`domain/contracts.test.ts` 增至 12 用例。
- 计划层：`PlanView` 新增 `recommendation`（`mood / forecast / primary / alternates`）；[plan.ts](file:///F:/Documents/Trae-CN/temp_20261119_02/app/src/infrastructure/local/plan.ts) 从 Dexie 读取 `progress / events / sessions / interest / freeStats / recLog`，词条与词书仍取旧运行时静态数据，`progOf` 使用 Dexie 进度映射而非旧 Store，避免新词判断漂移。
- 页面：[PlanPage.tsx](file:///F:/Documents/Trae-CN/temp_20261119_02/app/src/presentation/pages/PlanPage.tsx) 新增「今日推荐」区块，展示建议总量、新词 / 复习 / 错词、预计用时、预测依据、主推荐与替代方案；「采用建议数量」只把 `forecast.newCount / reviewCount` 填入草稿并提示「确认后点击保存计划」，不自动保存。无可用推荐时显示真实空状态。
- 门禁（2026-11-22 复验）：`npx tsc --noEmit` 0 错误；`npx vitest run` 48 文件 / 302 用例通过；`npm run build` 成功；`npx playwright test` 8/8 通过（8 个 spec，约 1.0m，退出码 0）；计划页新增用例验证「采用建议数量 → 草稿变化 → 保存后提交」。
- 未纳入：`kb-new / kb-syn / kb-quiz` 三类知识库提案在计划页仅在有真实来源时由 `RecommendSource` 注入，本次未注入，因此不出现；知识库页面仍按 U-09 的独立入口使用。

---

## 7. 门禁

### 7.1 进入 4.3 前（本次审核）

- [ ] 页面清单与批次获得确认。
- [ ] 通知占位、专项/知识库延后获得确认。
- [ ] 领域补充并入 4.4 的顺序获得确认。
- [ ] Token 新增 4 项获得确认。
- [ ] 组件 C-75~C-85 获得确认。

### 7.2 C4 出口

- [x] P0/P1 页面逐页对照通过（B1–B5 分批验收，B6 全站复核 19 条路由）。
- [x] 领域契约测试通过，旧向量保留（新增 `pickExtraWord` 向量，未改旧向量）。
- [x] 无 pageerror、无假数据、无占位冒充完成（占位页均明示“后续开放”）。
- [x] 既有测试不回退（当前 179/179）。
- [x] 未完成任务台账与缺口报告已更新（U-12 解除挂起，U-13~U-16 保留）。

### 7.3 B6 全站验收记录（2026-11-21）

- 回归：`npx tsc --noEmit` 0 错误；`npx vitest run` 32 文件 / 179 用例全通过；`npm run build` 成功。
- 主路由：`/home`、`/dictionary`、`/study`、`/review`、`/ai`、`/profile`、`/stats`、`/plan`、`/settings` 全部真实数据渲染，无 pageerror / console error。
- 其余路由：`/notifications`、`/exam`、`/kb`、`/kb/quiz`、`/kb/syn-quiz`、`/hidden`、`/custom`、`/status`、`/dictionary/jlpt-n5`、`/word/ja-taberu` 全部通过；占位页明确标注“后续开放”，无假题目、无假数据。
- P-10：见 §6.2，`100% SSS → EXTRA → 101% SSS+` 浏览器全流程通过。
- 结论：B6 全站验收通过；U-13~U-16 仍挂起，不作为 C4 出口阻塞项。

---

## 8. 结论

C4.2 没有改动任何代码、数据与规则。它只把“借用 osu 机制”限定在表现层，并把原计划中不能遗忘的任务重新钉在台账上。若本报告获批，4.3 才允许创建 Token、组件与页面骨架。

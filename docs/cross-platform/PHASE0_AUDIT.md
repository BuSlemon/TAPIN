# TAPIN 跨平台重建 · 阶段 0 项目审计报告

- 文档编号：XP-PHASE0-001
- 版本：V1.1（阶段 0 执行复审，口径调整为 Web + Android 双端）
- 日期：2026-11-22
- 范围：`F:\Documents\Trae-CN\temp_20261119_02` 全仓库（Web 应用、旧静态运行时、Android 工程、数据资产、文档与测试）；**iOS 暂缓，不在本次审计与验收范围**
- 约束：本 V1.1 复审为只读审计（不改业务代码、不部署），审计结论作为阶段 2 的输入；包名/品牌迁移与 APK 构建属于阶段 1 决策执行，已在本文件 §1.8 记录
- 依据：《TAPIN 跨平台重建总任务书 V2.1》、《TAPIN 项目最高级开发规范 AGENTS.md》、`docs/decisions/ADR-0001~0003`
- 复核基线：Git `db287cf`（966 文件）+ `7e737ee`（Gradle Wrapper）；APK `dist/TAPIN-0.1.0-debug.apk`（`com.tapin.app` / 0.1.0 / minSdk 26 / targetSdk 34）

---

## 0. 审计方法与边界

1. 逐目录检查实际代码与构建脚本，不以目录名推断功能。
2. 运行基线门禁复验：TypeScript 类型检查、单元测试；E2E 采用当日已记录的 17/17 结果（本轮未改代码）。
3. 对双端能力逐项标注证据等级：
   - **已验证**：本轮或当日有真实运行结果；
   - **已构建**：有真实构建产物/安装包，但未真机运行；
   - **代码级**：有源码但尚未编译/运行；
   - **未实现**：无代码；
   - **受阻**：依赖外部环境（真机、厂商系统、Cloudflare 账号）。
4. 当前环境：Windows 10/11 + Node v26.13.0 + npm 11.20.0 + OpenJDK 21；Android SDK（platform 34、build-tools 34.0.0、platform-tools 37.0.3）与 Gradle 8.10.2 已安装至 `C:\Android`；无真机/模拟器；无 macOS/Xcode（iOS 暂缓，不构成阻塞）。

---

## 1. 当前项目架构报告

### 1.1 交付形态

| 项目 | 现状 |
|---|---|
| 产品形态 | 单页 Web 应用（React），HashRouter，可静态部署 |
| 技术栈 | React 18 + TypeScript + Vite 5 + React Router 6 + Dexie 4 |
| 后端 | **不存在**（无 `server/`、无 API 服务、无数据库服务） |
| 数据策略 | local-first：IndexedDB 为唯一本地真实来源（ADR-0001 路线乙、ADR-0002） |
| 部署 | 纯静态站，站点 ID `37l8ddn2eniwfal2xqs`，`https://37l8ddn2eniwfal2xqs.traesite.cn` |
| 账号/同步 | 本地档案可用；登录、云同步显式返回 `LOCAL_ONLY` / `SYNC_NOT_CONFIGURED`，不伪造成功 |
| AI | 前端 Provider 与领域校验完整；仅允许同源 `/api/` 代理；当前无代理服务，功能显式报错 |
| 测试 | Vitest 48 文件 / 308 用例；Playwright 17 用例（390×844，msedge） |

### 1.2 代码分层（`app/src`）

```
app/
├─ app/                 # 启动、路由、Provider、AppShell
├─ application/
│  └─ contracts/        # 18 个服务契约（learning/review/plan/stats/notification/...）
├─ domain/              # 纯领域层（11 个模块）
│  ├─ scoring/          # 评分、评级、EXTRA 资格
│  ├─ srs/              # 复习权重与间隔
│  ├─ review/           # 掌握度与错题策略
│  ├─ settle/           # 会话结算、EXTRA 计分
│  ├─ questions/        # 10 题型注册、生成、判定
│  ├─ schedule/         # 推荐模型（新词/复习/错题）
│  ├─ notification/     # 通知策略、暂停、稍后提醒
│  ├─ plan/             # 计划规则
│  ├─ profile/          # 等级、成就
│  ├─ kb/               # 知识库出题
│  ├─ ai/               # AI 响应结构化校验
│  └─ account/          # 账号领域规则
├─ infrastructure/
│  ├─ local/            # 20 个本地适配器 + Dexie 数据访问
│  ├─ legacy/           # 旧运行时桥接（types/bridge/manifest）
│  ├─ ai/               # Provider 适配（OpenAI 兼容）
│  └─ speech/           # 朗读适配
├─ presentation/        # 22 个页面、组件、hooks、动效、导航、样式
└─ shared/              # ApiResponse、通用工具
```

与 `AGENTS.md` 建议的 `features/` 垂直模块相比，当前采用 `domain + infrastructure + presentation` 水平分层；**功能等价，但资产复用边界需要在新 Monorepo 中重新映射**（见 §5）。

### 1.3 旧运行时与数据资产

- 根目录 `js/` 为旧静态运行时，已冻结；`app/src/infrastructure/legacy` 通过桥接复用其分词、语法、辞书能力。
- 根目录 `data/` 为唯一权威数据源（18 个文件，约 19.6 MB）：`words-ja/en`、`corpus-ja/en`、`corpus-index`、`sent-zh`、`jlpt-exam`、`grammar-ja`、`kb-*` 等。
- `app/public/legacy/*` 由 `app/scripts/sync-legacy.mjs` 在构建时复制生成，**直接修改会被覆盖**。
- 数据规模（沿用 `docs/phase0/CURRENT_ARCHITECTURE.md` 实测口径）：47,415 词条（日 30,137 / 英 17,278），约 10.8 万义项；质量分级 verified / reviewed / unreviewed / ai。
- 设计 Token 唯一来源：根目录 `css/tapin-tokens.css`。

### 1.4 本地持久化

- Dexie 数据库：`tapin.db`，Schema V2，13 张表：
  `progress`、`sessions`、`settlements`、`events`、`customWords`、`kbWords`、`state`、`meta`、`kbMaterials`、`kbItems`、`kbQuestions`、`kbTasks`、`kbSynState`。
- 关键事实：`events` 已有 `source` 维度（学习 / 通知 / AI 训练）；`settlements` 以 `sessionId` 关联；`progress` 有 `[lang+state]`、`[lang+dueAt]` 复合索引。
- 迁移：`db/migration.ts` 提供计数校验、KB 分片恢复、快照导入与回滚；单元测试 10 例覆盖。
- 页面禁止直接 import 数据库文件，只允许 `infrastructure/local` 内部使用。

### 1.5 学习核心（当前真实实现）

| 能力 | 实现位置 | 关键规则 |
|---|---|---|
| 出题 | `domain/questions` | 10 题型、5 桶权重（30/20/20/15/15）、数据不足降级 |
| 判分 | `domain/scoring` | 加权正确率；跳过 0；提示 ×0.6 |
| 评级 | `domain/scoring` | 13 档：97 S、98 S+、99 SS、100 SSS、101 SSS+（含 S-/A+/A/A-/B+/B/C/D） |
| 结算 | `domain/settle` | 正式分 ×1.2 + FULL COMBO 50；EXTRA +1 上限 101 |
| SRS | `domain/srs` | 掌握度 <25/45/65/82 → 1/2/4/7/14 天；错题且掌握度 <60 减 1 天；连击 ≥3 加 2 天 |
| 掌握度 | `domain/review` | 新词 +18、复习 +10、提示 +4、答错 -8、跳过 0；85 且连击 2 → mastered |
| 推荐 | `domain/schedule` | 新词/复习/错题预算，按到期、错误、通知冷却加权 |
| 通知 | `domain/notification` | 5–480 分钟，默认 60；9:00–22:00；连续忽略降频；暂停今日 |
| 会话 | `infrastructure/local/learning.ts` + `SessionRunner` | 幂等结算、断点恢复、真实事件落库 |

### 1.6 平台适配缝

`application/contracts/platform.ts` 已定义 `PlatformService`：能力探测、权限请求、系统通知发送；当前浏览器实现明确声明 `background: false`，不伪装后台调度。该契约是 Android 原生壳的第一接入点（iOS 未来复用时沿用同一契约）。

### 1.7 质量基线（2026-11-22 阶段 0 复审实跑）

| 门禁 | 结果 | 证据 |
|---|---|---|
| `npm run typecheck` | 通过，0 错误 | 本轮实跑 |
| `npm test`（vitest） | 48 文件 / 308 用例全部通过 | 本轮实跑，55.1s |
| `npm run build` | 最近一次成功（动态交互 V2） | 本轮未重跑，无代码变更 |
| `npx playwright test` | 17/17 通过（含 6 个动效场景） | 当日记录，本轮未重跑 |
| Android `assembleDebug` | BUILD SUCCESSFUL，产出 8.84 MB APK | 本轮实跑 |
| Android `testDebugUnitTest` | DomainContractTest 12/12 通过 | 本轮实跑 |
| 部署 | `dep_6b029412e3c64119289c1631` 成功（历史线上版本） | 未重新部署 |

### 1.8 Android 工程（`android/`）

- 包名 `com.tapin.app`（已从 `com.wordflow.app` 迁移），应用名 TAPIN，v0.1.0，Compose + Room + WorkManager + RemoteViews，minSdk 26 / targetSdk 34。
- 已有：通知渠道、`POST_NOTIFICATIONS` 运行时请求、4 选项 `notif_micro.xml`、答题/稍后/暂停接收器、AlarmManager 精确闹钟 + WorkManager 兜底、开机恢复、`Grade/Srs/Settle` 与 Web 同阈值。
- `DomainContractTest.kt` 直接读取 `app/contracts/domain-contract.v1.json`，校验评分、SRS、掌握度、结算向量。
- **本轮已构建**：Android SDK 34 + build-tools 34.0.0 + Gradle 8.10.2 安装完成，`assembleDebug` 成功，产出 `dist/TAPIN-0.1.0-debug.apk`（8.84 MB，SHA256 `2B1A4CA5…2DDEFE3`），aapt 验证 package/version/minSdk/targetSdk 与标签均正确；`testDebugUnitTest` 12/12 通过；Gradle Wrapper 已提交（`7e737ee`）。
- **仍存限制**：`SeedWords` 仅 4 条样例；UI 为独立原型，未接入正式 React 产品；未真机/模拟器验证通知、权限、Doze 与厂商兼容；debug 签名不可分发。

### 1.9 已知缺口（按 V2.1 双端口径）

1. Web 端无真实系统通知后台调度（`background: false`），通知能力仅在页面打开时有效。
2. 双端尚未共享统一数据层与同步协议；无后端，Cloudflare 接入待用户提供账号（决策已记录，接入前保持 `LOCAL_ONLY`）。
3. Monorepo 尚未建立：Git 已初始化（`db287cf`），但 `apps/web` + `packages/*` 的目录迁移尚未执行。
4. 全量离线词库（约 19.6 MB）尚未完成 Android 打包/首启导入与冷启动、内存专项验证。
5. Android 尚未真机验证：通知栏答题、精确闹钟、Doze、进程回收、重启恢复、厂商系统差异均无运行时证据。
6. Android UI 仍为原型，未接入正式 React 产品；`SeedWords` 仅 4 条样例。
7. 正式签名、渠道包与发布链路未建立。

---

## 2. 全站功能地图

### 2.1 一级流程

```
启动 → 首页（今日计划/进度/复习/过往单词）
        ├─ 开始学习 → 背词（Combo/四宫格/提示/跳过）→ 结算（评级/FULL COMBO/三栏）
        │                └─ EXTRA STAGE（100 分且零错零跳零提示）→ 追加题 → 最终评级
        ├─ 复习 → 到期/薄弱词列表 → 学习会话
        ├─ 词书 → 词书详情 → 词条详情（释义/例句/词形/关系/朗读/AI 解析入口）
        ├─ 辞书检索 → 结果 → 词条详情
        ├─ 考核（JLPT/CEFR）→ 试卷 → 成绩
        ├─ 知识库（语法/短语/近义）→ 条目 → 测验/近义测验
        ├─ AI 情景训练（本地语料）
        ├─ 通知中心（历史/统计/设置入口）
        ├─ 统计（今日/累计/图表）
        ├─ 计划（每日目标/学习偏好/推荐策略）
        └─ 我的 → 设置 / 自定义词 / 生词本 / 隐藏词 / 状态
```

### 2.2 路由与页面清单（22 页）

| 路由 | 页面 | 主要职责 | 数据来源 | 状态 |
|---|---|---|---|---|
| `/home` | OverviewPage | 今日计划、目标进度、复习入口、过往单词 | progress/sessions/plan | 已实现 |
| `/study` | StudyPage | 学习会话容器、断点恢复 | local/learning | 已实现 |
| `/result/:id` | ResultPage | 结算、评级、FULL COMBO、三栏指标 | settlements | 已实现 |
| `/extra/:id` | ExtraPage | EXTRA STAGE 追加题与最终评级 | settle/scoring | 已实现 |
| `/review` | ReviewPage | 到期/薄弱词、复习启动 | progress/SRS | 已实现 |
| `/dictionary` | DictionaryPage | 词书列表与检索入口 | legacy 辞书 | 已实现 |
| `/dictionary/:dictId` | DictWordsPage | 词书词条列表 | legacy 辞书 | 已实现 |
| `/word/:wordId` | WordDetailPage | 词条详情、例句、词形、关系、朗读 | legacy 辞书 | 已实现 |
| `/hidden` | HiddenWordsPage | 隐藏词管理 | state/progress | 已实现 |
| `/custom` | CustomWordsPage | 自定义词增删 | customWords | 已实现 |
| `/status` | StatusPage | 本地服务健康/数据计数 | meta/health | 已实现 |
| `/ai` | AiTrainingPage | AI 情景训练（本地语料、分词、语法卡） | legacy + events | 已实现（本地） |
| `/notifications` | NotificationCenterPage | 通知历史、触达统计、开关 | notification 服务 | 已实现（站内） |
| `/stats` | StatsPage | 正确率、累计、图表 | sessions/settlements | 已实现 |
| `/plan` | PlanPage | 每日目标、新词/复习配比、时段 | plan/state | 已实现 |
| `/profile` | ProfilePage | 等级、成就、数据概览、入口 | profile/stats | 已实现 |
| `/settings` | SettingsPage | 语言、学习、通知、AI、音效、动效 | storage | 已实现 |
| `/exam` | ExamPage | JLPT/CEFR 试卷与成绩 | jlpt-exam | 已实现 |
| `/kb` | KbPage | 知识库分类与列表 | kb-* | 已实现 |
| `/kb/:itemId` | KbItemPage | 知识条目详情 | kb-* | 已实现 |
| `/kb/quiz` | KbQuizPage | 知识库测验 | kb | 已实现 |
| `/kb/syn-quiz` | KbSynQuizPage | 近义辨析测验 | kb-synonyms | 已实现 |

### 2.3 功能域地图

| 功能域 | 覆盖页面 | 核心服务 | 可跨端复用性 |
|---|---|---|---|
| 学习会话 | study/result/extra | learning + scoring + settle | 高（纯 TS 领域） |
| 复习调度 | review/home | srs + review + schedule | 高 |
| 词库/辞书 | dictionary/word/hidden/custom | legacy bridge + library | 中（依赖旧运行时与大词库） |
| 考核 | exam | local/exam | 中 |
| 知识库 | kb×4 | local/kb + domain/kb | 中 |
| AI 训练 | ai | local/ai-training + legacy 分词 | 中（本地语料） |
| 通知 | notifications + 全局 HeadsUp | local/notification + domain/notification | 中（平台能力需重写） |
| 统计 | stats/profile | local/stats | 高 |
| 计划/设置/档案 | plan/settings/profile | local/plan/storage/account | 高（存储适配需替换） |

---

## 3. 页面/模块盘点

### 3.1 模块清单

| 层 | 模块 | 文件/入口 | 备注 |
|---|---|---|---|
| 应用层 | 启动与路由 | `app/App.tsx`、`app/router` | HashRouter；`*` → `/home` |
| 契约层 | 18 个服务契约 | `application/contracts/*.ts` | 统一 `ApiResponse` |
| 领域层 | 11 个纯领域模块 | `domain/*` | 无 DOM/IndexedDB 依赖 |
| 基础设施 | 20 个本地适配器 | `infrastructure/local/*` | 唯一可访问 Dexie 的层 |
| 基础设施 | 旧运行时桥 | `infrastructure/legacy/*` | 加载 `public/legacy` |
| 基础设施 | AI Provider | `infrastructure/ai/provider.ts` | 同源 `/api/` 限制 |
| 表现层 | 22 个页面 | `presentation/pages/*` | 页面不直接访问 DB |
| 表现层 | 组件体系 | `presentation/components/*` | 基础/复合/业务/装饰 |
| 表现层 | 动效系统 | `presentation/motion/*` + `ds.css` | L0–L3，reduced 双套降级 |
| 数据 | 词库与语料 | `data/*` | 唯一权威数据源 |
| 数据 | Dexie 访问 | `infrastructure/local/db/*` | 13 表、Schema V2 |
| 原生原型 | Android | `android/app/src/main/*` | 独立原型，未集成 |

### 3.2 组件与设计系统

- 基础组件：按钮、文本、进度条、色块、Toast、Sheet、Overlay。
- 复合组件：答题卡、选项、反馈条、结算评级、图表、通知卡。
- 业务组件：单词卡、词条行、计划卡、统计块。
- 装饰层：`GeometricLayer`（几何碎片、漂浮、指针视差）。
- 设计 Token：`css/tapin-tokens.css` + `presentation/styles/ds.css`；动画时长 `--t-dur-1..6`、`ambient`。
- 页面骨架：`PageShell`（`t-page__head/body/footer`）、`PageTransition`（单层状态机）。

---

## 4. 已确定产品规则盘点（不得擅自更改）

### 4.1 评分与评级

- 正式成绩 = 加权正确率：`earned / total × 100`，保留 2 位。
- 跳过 = 0 分；答对但使用提示 = ×0.6。
- 13 档阈值（自高到低）：
  `SSS+ 101`、`SSS 100`、`SS 99`、`S+ 98`、`S 97`、`S- 95`、`A+ 92`、`A 88`、`A- 84`、`B+ 78`、`B 70`、`C 60`、`D 0`。
- EXTRA 资格：正式会话全部提交、零错、零跳过、零提示、百分制 ≥100，且设置未关闭 EXTRA；复习会话不触发。
- EXTRA 结算：答对 +1，上限 101；最终评级按合并分重算。

### 4.2 掌握度与 SRS

- 新词答对 +18；复习答对 +10；提示答对 +4；答错 -8；跳过 0。
- 掌握：mastery ≥85 且连续答对 ≥2 → `mastered`，不回退。
- 错误连击 ≥4 或累计错误 ≥8 → leech，掌握度上限 45；连续答对 ≥3 恢复。
- 复习间隔：<25 → 1 天；<45 → 2 天；<65 → 4 天；<82 → 7 天；其余 14 天。
- 近期有错且掌握度 <60 → 间隔减 1 天（最低 1）；连击 ≥3 → 加 2 天。

### 4.3 会话与计划

- 会话必须幂等结算；同一 `sessionId` 不得重复入库。
- 学习记录、结算、事件必须同事务写入。
- 修改计划不得覆盖已产生的学习历史。
- 每日目标与新词/复习配比由计划页配置；推荐引擎按预算出题，数据不足时降级。

### 4.4 通知

- 间隔 5–480 分钟，默认 60；默认时段 9:00–22:00。
- 连续忽略 ≥3 次降频；≥5 次暂停；稍后提醒默认 10 分钟；支持暂停今日。
- 通知作答只累计通知侧证据，**不改变正式掌握度、SRS 与会话结算**。
- 浏览器能力必须显式报告：`background: false`；不得伪装后台推送。

### 4.5 数据与账号

- 本地数据为唯一真实来源；页面不得直接访问 DB。
- 账号登录、云同步未配置时必须返回明确错误码，不得伪造成功。
- 事件必须带唯一 ID 与来源；重要写操作需幂等。
- 数据导入必须可回滚；迁移必须有版本记录。

---

## 5. 保留 / 迁移 / 重写 / 废弃对照表

| 资产/模块 | 处置 | 目标位置 | 说明 |
|---|---|---|---|
| `domain/scoring` | **保留** | `packages/core/scoring` | 与 Android `Grade.kt` 共用契约向量 |
| `domain/srs`、`review`、`settle` | **保留** | `packages/core/*` | 纯函数，无平台依赖 |
| `domain/questions` | **保留** | `packages/core/questions` | 10 题型；原生端可直接复用规则 |
| `domain/schedule`、`plan`、`profile` | **保留** | `packages/core/*` | 推荐与等级规则 |
| `domain/notification` | **保留** | `packages/core/notification` | 策略纯函数；平台调度重写 |
| `domain/kb`、`ai`、`account` | **保留** | `packages/core/*` | 领域校验 |
| `application/contracts/*` | **迁移** | `packages/platform` + `packages/core` | 拆分平台契约与领域契约 |
| `infrastructure/local/db/*` | **重写** | 各端 `data` 模块 | Web 保留 Dexie；Android 用 SQLite（iOS 暂缓，不建工程），统一逻辑 Schema |
| `infrastructure/local/*` 业务适配 | **迁移/重写** | `packages/core` + 平台适配 | 逻辑复用，I/O 替换 |
| `infrastructure/legacy/*` | **迁移** | `packages/data/legacy-bridge` | 词库/分词/语法继续复用，逐步收敛 |
| `infrastructure/ai/provider.ts` | **迁移** | `packages/platform/ai` | 双端统一走服务端代理 |
| `presentation/pages/*` | **迁移** | `apps/web`（Capacitor 壳复用） | 不重写视觉与交互 |
| `presentation/components/*` | **保留** | `packages/ui` | 设计与组件体系 |
| `presentation/motion/*` + `ds.css` | **保留** | `packages/ui/motion` | L0–L3 动效与 reduced 降级 |
| `css/tapin-tokens.css` | **保留** | `packages/ui/tokens` | 唯一 Token 来源 |
| `data/*`（18 文件） | **保留** | `packages/data/raw` | 唯一权威语料；新增构建产物 |
| `js/` 旧运行时 | **保留（冻结）** | `packages/data/legacy-runtime` | 仅供桥接，不再新增功能 |
| `android/` 原型 | **重写** | `apps/android` | 保留通知与领域测试思路，UI/数据层重建 |
| 旧静态 `index.html`/`screens-*` | **废弃（线上保留归档）** | `archive/legacy-web` | 不参与新双端 |
| Web 站内通知卡 | **保留** | `packages/ui` | Web 降级形态；原生端用系统通知 |
| 账号/同步占位实现 | **重写** | `services/api` + `packages/platform` | 需真实后端与冲突处理 |
| 部署脚本/站点配置 | **保留** | `apps/web` | 继续静态部署 Web 端 |

---

## 6. 模块依赖图

```
                       ┌────────────────────────────┐
                       │        apps/web            │
                       │  pages / components / ui   │
                       └─────────────┬──────────────┘
                                     │ 只依赖契约
                       ┌─────────────▼──────────────┐
                       │     application/contracts  │
                       └───────┬─────────────┬──────┘
                               │             │
                 ┌─────────────▼───┐   ┌─────▼────────────────┐
                 │  domain (纯 TS) │   │  platform 适配接口    │
                 │ scoring/srs/... │   │ notification/storage │
                 └─────────────┬───┘   └─────┬────────────────┘
                               │             │
        ┌──────────────────────▼───┐   ┌─────▼─────────────────────────┐
        │ infrastructure/local     │   │ Web / Android 平台实现        │
        │ Dexie / legacy bridge    │   │ Dexie / SQLite / 原生通知      │
        └──────────────┬───────────┘   └───────────────────────────────┘
                       │
        ┌──────────────▼───────────┐
        │ data/* + public/legacy   │
        │ 词库 / 语料 / 旧运行时    │
        └──────────────────────────┘

约束：
1. presentation 不得直接访问 infrastructure 或 Dexie。
2. domain 不得依赖 DOM、IndexedDB、平台 API。
3. 平台差异只能通过 application/contracts 进入。
4. 评分/SRS/结算的唯一真实来源是 domain + domain-contract.v1.json。
```

---

## 7. 阶段 0 结论（V2.1 双端口径）

### 7.1 分端结论

| 端 | 结论 | 证据等级 | 说明 |
|---|---|---|---|
| Web | **可运行、可测试、可构建、可部署** | 已验证 | 类型检查 0 错误、308 用例通过（本轮实跑）；Playwright 17/17（当日记录）；线上静态部署可用 |
| 共享核心 | **可复用起点成立** | 已验证 | `domain` 11 个纯逻辑模块无平台依赖；`domain-contract.v1.json` 已冻结并被两端测试读取 |
| Android | **可构建、可安装（debug），未真机验证** | 已构建 | APK 8.84 MB 真实产出，aapt 元数据正确；`DomainContractTest` 12/12 通过；通知栏答题、Doze、重启恢复等均无运行时证据 |
| iOS | **暂缓** | 不适用 | 按 V2.1 不在本轮审计与验收范围，不计为缺口，不创建空壳工程 |

### 7.2 核心判断

1. Web 端是完整产品，学习核心（评分、SRS、掌握度、结算、题型、计划、通知策略）与设计系统具备高复用价值，是双端重建的资产基础。
2. `domain` 层满足“纯逻辑、无平台依赖”，叠加已冻结的跨语言契约向量，构成 Web 与 Android 之间唯一可信的规则一致性机制；Kotlin 侧 `Grade/Srs/Settle` 与契约测试已证明该机制可执行。
3. 真正的缺口集中在五类：**原生通知能力**（Web 受限、Android 未真机验证）、**统一数据层与同步协议**（无后端，Cloudflare 待接入）、**Monorepo 与共享包边界**（尚未迁移）、**全量离线词库在移动端的导入与性能**（未验证）、**构建发布链路**（debug 签名、无渠道包）。
4. Android 已从旧审计的“代码级原型”升级为“已构建、可安装、契约测试通过”，但按 AGENTS.md「没有测试和验证不得宣称功能正常」的约束，**不得宣称原生端已完成**；其 UI 仍为独立 Compose 原型（`SeedWords` 仅 4 条样例），尚未接入正式产品数据与页面。
5. 本轮复审未修改业务代码；阶段 1 已批准并关闭（7 项决策见 `PHASE1_ARCHITECTURE_PLAN.md` §12）。

### 7.3 阶段 0 门禁

| 门禁项 | 结果 |
|---|---|
| 全仓库结构、技术栈、页面/模块、数据、测试盘点完成 | 通过 |
| 双端能力逐项标注证据等级（已验证 / 已构建 / 代码级 / 未实现 / 受阻） | 通过 |
| 与 AGENTS.md 及《总任务书 V2.1》的差距分析形成阶段映射 | 通过（见 §8） |
| 已确定产品规则（评分/Combo/SRS/通知/词库）有唯一可信来源 | 通过（`domain` + 契约向量） |
| 未以假数据或未验证结果宣称完成 | 通过 |
| 阻塞项已显式登记（真机、Cloudflare 账号、签名密钥） | 通过（见 §8） |

**结论：阶段 0 门禁通过，可进入阶段 2（学习核心统一抽取与 Monorepo 迁移）。** 阶段 2 的第一步必须是“行为不变的结构迁移”，并以 Web 308 用例与 Android 12 项契约测试全绿作为每次移动的回归门禁。

---

## 8. 双端差距与 V2.1 阶段映射

### 8.1 差距 → 阶段映射

| # | 差距（现状证据等级） | 归属阶段 | 主要工作 | 验收证据 | 依赖/阻塞 |
|---|---|---|---|---|---|
| G1 | 共享核心未成包：`domain` 嵌在 `app/src`，Kotlin 侧为同规则副本（已构建） | 阶段 2 | 抽取 `packages/core`，Web 改为引用，Kotlin 继续以契约测试对齐 | Web 308 用例全绿 + Android 12/12 | 无 |
| G2 | Monorepo 未建立：仓库仍为 `app/` 单包布局（已验证） | 阶段 2 | 建立 npm workspaces（`apps/web` + `packages/*`），逐包迁移 | `typecheck`、`test`、`build` 在每一步后全绿 | 需分步执行，禁止一次性搬空 |
| G3 | 双端数据层未统一：Web 为 Dexie 13 表，Android 为 Room 独立原型（已验证 / 已构建） | 阶段 3 | 统一逻辑 Schema、事件信封、幂等键、恢复与迁移策略 | Schema 对照表 + 迁移/回滚/幂等测试 | 无 |
| G4 | 无后端与账号同步：登录/同步显式 `LOCAL_ONLY`（已验证） | 阶段 3 | 同步协议与 Outbox 设计；Cloudflare Workers + D1/R2 接入 | 双端同步一致性测试、冲突用例 | **受阻：等待用户提供 Cloudflare 账号**；接入前保持 `LOCAL_ONLY` 不得伪造 |
| G5 | Web 无系统级后台通知：`background: false`，仅站内 HeadsUp（已验证） | 阶段 4 | 保持降级形态；完善站内通知中心与能力声明 | Playwright 通知链路用例 | 浏览器能力上限，不得伪装后台调度 |
| G6 | Android 未真机验证：通知栏答题、权限拒绝、Doze、进程回收、重启恢复、厂商差异（受阻） | 阶段 5 / 6 | 真机安装与场景矩阵回归 | 场景矩阵逐项通过记录 | **受阻：无真机/模拟器**；待用户安装反馈 |
| G7 | Android UI 未接入正式产品：独立 Compose 原型，`SeedWords` 4 条（已构建） | 阶段 5 | 接入正式词库与服务契约，复用 Web 页面策略 | 首页/学习/结算/通知全链路可跑通 | 依赖 G1、G3 |
| G8 | 全量离线词库未在移动端验证：19.6 MB / 47,415 词条（已验证规模，未验证导入） | 阶段 3 / 5 | 首启导入、冷启动、内存与检索耗时预算 | 冷启动 ≤2s、内存与检索基准记录 | 依赖 G3；不达标再评估替换检索实现 |
| G9 | 发布链路缺失：debug 签名、无渠道包与版本策略（已构建） | 阶段 7 | 正式 keystore、release 构建、版本与更新策略 | 可分发 release APK + 签名校验 | **待用户决策密钥保管方式** |
| G10 | 跨端一致性回归未闭环：无 golden trace 对比（未实现） | 阶段 6 | 同一事件序列在双端产出同一状态 | golden trace 双端一致 | 依赖 G1、G3 |

### 8.2 与阶段 1 决策的一致性核对

| 决策 | 本审计对应 |
|---|---|
| 双端范围 Web + Android，iOS 暂缓 | §7.1 不将 iOS 计为缺口 |
| 包名 `com.tapin.app` | §1.8 已验证（aapt） |
| 后端 Cloudflare（待账号） | G4，未接入前保持 `LOCAL_ONLY` |
| Git + Monorepo | 基线 `db287cf`/`7e737ee`；G2 阶段 2 执行 |
| 全量离线词库 | G8 |
| 通知保留完整功能，精确闹钟受限时降级 | §1.8 已移除 `USE_EXACT_ALARM`，G6 验证降级路径 |
| 保留完整功能 | §2/§3/§5 资产处置均为“保留/迁移”，无删除项 |

### 8.3 风险登记

| 风险 | 影响 | 缓解 |
|---|---|---|
| WebView/TS 性能不达标（阶段 5 实测） | 移动端体验 | 保留 `packages/core` 边界；触发条件满足再评估原生/KMP，不提前重写 |
| Cloudflare 账号未就绪 | 阶段 3 后端部分停滞 | 先行完成同步协议与本地 Outbox，部署延后不影响双端本地功能 |
| 无真机导致 Android 验收不完整 | 阶段 6 门禁 | 以用户安装 APK 反馈替代，未验证项一律标注“未验证” |
| Monorepo 迁移引入回归 | Web 现有功能 | 一次只移动一个包，每步跑完整门禁 |

# TAPIN 重建路线图（W0–W8）

- 版本：v0.2（新增任务级持续备份制度）
- 日期：2026-12-01
- 原则一：每个任务完成即保存；前一阶段未完成阶段归档与用户本地确认，不得进入下一阶段
- 原则二：任一次任务保存必须是“远端推送成功 + 独立克隆验证通过”，否则不算已保存
- 每阶段均按“任务级保存（逐任务）→ 阶段级归档 → 独立克隆验证 → 完整下载 → 用户确认”的闭环交付
- 三级保存制度详见 [05-STRUCTURE-BACKUP-DELIVERY.md](./05-STRUCTURE-BACKUP-DELIVERY.md)

## 0. 阶段总览

| 阶段 | 名称 | 核心产出 | 进入下一阶段的门禁 |
| --- | --- | --- | --- |
| W0 | 全新项目初始化与需求冻结 | 规划基线、仓库骨架、环境与备份体系 | 需求/架构签字；W0 备份与下载验收 |
| W1 | 视觉系统与前端工程基座 | Token、组件库、App Shell、路由骨架 | 视觉与响应式验收；W1 备份 |
| W2 | 账户、领域模型与数据库 | Auth、核心 Schema、RLS、仓储契约 | RLS/迁移/认证验收；W2 备份 |
| W3 | 学习系统与复习引擎 | 计划、学习、复习、评级、结算、统计 | 引擎契约与主流程验收；W3 备份 |
| W4 | 词典系统 | 辞书、词条、笔记、自定义词、隐藏词 | 内容/检索/CRUD 验收；W4 备份 |
| W5 | Local-first 与数据同步 | outbox、增量同步、冲突、游客升级 | 离线/冲突/多设备验收；W5 备份 |
| W6 | AI / CHAT | AI 助手、房间、房间 AI、安全代理 | 安全/配额/房间验收；W6 备份 |
| W7 | Android 与 PC 通知系统 | Android 壳、本地通知、Web Push | 设备/投递/偏好验收；W7 备份 |
| W8 | 整体验收与正式交付 | 全量回归、发布、恢复演练、交付包 | 用户最终验收；W8 备份 |

## 0.1 三级保存制度（本版新增，全阶段强制）

| 级别 | 触发时机 | 保存位置 | 标签 | 是否可覆盖 |
| --- | --- | --- | --- | --- |
| 任务级 | 每个任务完成 | `TAPIN-SAVE/W<n>/tasks/T<m>/project` | `backup-w<n>-t<m>-verified` | 否 |
| 阶段级 | 阶段全部任务完成 | `TAPIN-SAVE/W<n>/project` | `backup-w<n>-verified` | 否 |
| 用户本地 | 阶段交付时 | 用户 Windows 本地 | — | 由用户自行管理 |

### 0.1.1 任务划分

每个阶段启动时把范围拆成可独立验收的任务，编号 `W<n>-T<m>`，在阶段报告中冻结；任务粒度要求：可在单个工作周期完成、有明确测试、可独立恢复。W0 任务清单见 04，其余阶段按下表在启动时确认具体任务名，不得事后补记。

| 阶段 | 任务级保存点 |
| --- | --- |
| W0 | T0.1 仓库基线、T0.2 前端骨架、T0.3 后端占位、T0.4 需求冻结、T0.5 备份工具链、T0.6 环境模板、T0.7 质量门禁；T0.8 阶段归档；T0.9 用户确认 |
| W1 | T1.1 Token 落地、T1.2 基础组件、T1.3 App Shell、T1.4 路由骨架、T1.5 响应式与可访问性、T1.6 动效、T1.7 视觉验收 |
| W2 | T2.1 环境与配置、T2.2 迁移与领域表、T2.3 RLS、T2.4 Auth、T2.5 仓储契约、T2.6 账户设置、T2.7 隔离测试 |
| W3 | T3.1 学习计划、T3.2 学习会话、T3.3 评级与 SRS、T3.4 复习队列、T3.5 结算统计、T3.6 打卡周报、T3.7 契约测试 |
| W4 | T4.1 词书模型与导入、T4.2 检索、T4.3 词条详情、T4.4 笔记、T4.5 自定义词、T4.6 隐藏词、T4.7 词书验收 |
| W5 | T5.1 Dexie schema、T5.2 outbox、T5.3 增量拉取、T5.4 冲突、T5.5 游客升级、T5.6 可观测性、T5.7 多设备演练 |
| W6 | T6.1 AI 代理、T6.2 通用对话、T6.3 会话上下文、T6.4 房间、T6.5 房间 AI、T6.6 配额与过滤、T6.7 安全测试 |
| W7 | T7.1 Capacitor 壳、T7.2 原生通知、T7.3 TTS、T7.4 Web Push、T7.5 偏好与频控、T7.6 设备矩阵、T7.7 通知回流 |
| W8 | T8.1 全量回归、T8.2 性能、T8.3 安全、T8.4 恢复演练、T8.5 部署与回滚、T8.6 发布文档、T8.7 最终交付 |

### 0.1.2 每个任务的九步保存流程

1. 执行该任务对应测试（单元/契约/构建，按任务定义）。
2. `git status` 检查工作区，确认无遗漏的有效文件、无临时文件。
3. 扫描密钥、`.env`、Token、私钥；命中即停止。
4. 创建独立提交，信息含阶段与任务编号，如 `feat(w0-t0.2): scaffold web shell`。
5. 推送 `origin` 对应开发分支，记录提交 SHA。
6. 用 `git archive` 将该提交导出为 `TAPIN-SAVE/W<n>/tasks/T<m>/project` 全量快照。
7. 生成 `FILELIST.txt`、`MANIFEST.sha256`、`SNAPSHOT.json`、`TASK-REPORT.md`。
8. 推送备份仓提交，在独立临时目录克隆该提交，校验清单与 SHA-256，完成基础构建/测试。
9. 验证通过后创建 `backup-w<n>-t<m>-verified` 标签并推送；更新任务保存报告。

### 0.1.3 例外与边界

- 任务未产生源码修改时，仍须提交任务报告与恢复元数据，不得为制造提交而改代码。
- 任务级快照一经 `verified` 标签固化，不得被后续任务覆盖、修改或删除。
- 任务级保存失败时立即停止后续任务，按 05 的失败处理规则执行；不得只报告“本地已提交”。
- 任务级保存不能替代阶段级归档；阶段级归档不能替代用户本地下载确认。

## W0 — 全新项目初始化与需求冻结

### 目标

建立全新、可构建、可测试、可备份的项目基线；冻结产品需求、技术决策与视觉约束；建立阶段备份和完整下载机制。不开发业务功能。

### 功能范围

- 冻结 PRD、架构、数据模型边界、阶段计划。
- 建立 Monorepo、TypeScript、Lint、测试、构建、环境模板。
- 建立最小 Web 健康壳（仅渲染项目状态，不含业务页面）。
- 建立 Supabase 本地开发与迁移空基线（不建业务表）。
- 建立备份仓目录规范、快照脚本、校验脚本、报告模板。
- 记录设计源文件版本与校验值。

不包含：登录、学习、辞书、AI、房间、通知、Android 业务实现。

### 技术方案

- npm workspaces Monorepo（待 W0 ADR 确认）。
- React 18 + Vite + TypeScript 严格模式，最小健康壳。
- Vitest、Testing Library、Playwright、ESLint、Prettier。
- Supabase CLI 本地实例；`.env.example` 仅变量名。
- 备份脚本：rsync 快照、SHA-256 manifest、独立克隆校验。
- 文档即代码：PRD/架构/路线图/W0 方案全部入库。

### 文件和模块交付物

```text
README.md
.gitignore
package.json
tsconfig.base.json
eslint.config.js
prettier.config.cjs
apps/web/                 最小健康壳
packages/shared/          类型与基础工具
packages/ui/              空包与 Token 占位
packages/engine/          空包与测试占位
packages/local-db/        空包与 schema 占位
packages/dictionary/      空包
supabase/config.toml
supabase/migrations/      空基线
docs/plan/                本规划全部文档
docs/adr/                 W0 ADR
docs/stages/W0-*.md       W0 报告
tools/backup/            快照与校验脚本
scripts/check.sh          统一质量门禁
tests/backup/             备份工具自测
```

### 前置依赖

- 用户批准本规划与 W0 方案。
- 确认 C1 目录结构（Monorepo 或单包，见 05 §13），未确认前不启动 W0 编码。
- 确认独立 Supabase 开发项目（不得使用生产库）。
- 确认 `TAPIN-SAVE` 可见性（建议私有）与真实推送权限。
- 确认设计源文件权威版本与字体授权。
- 确认学习算法参数、语料授权、AI Provider 等未决项的处理方式。

### 测试要求

- `npm run typecheck`、`npm run lint`、`npm run test`、`npm run build` 全部通过。
- 备份脚本自测：快照包含/排除、manifest 生成、篡改检测、恢复校验。
- 仓库卫生检查：无 `.env`、无私钥、无 `node_modules`、无 gitlink。
- 最小健康壳可在桌面与 390px 宽度渲染，无横向溢出。

### 验收标准

- PRD、架构、路线图、W0 方案通过用户评审并标记 v1.0。
- 所有未决前置条件有明确结论或书面延期决定。
- 主仓库提交并推送成功。
- T0.1–T0.7 每个任务均有 `W0/tasks/T0.x/project` 全量快照与 `backup-w0-t0.x-verified` 标签。
- 备份仓库 `W0/project` 完整、manifest 与 SHA-256 通过。
- 标签 `backup-w0-verified` 存在且从远端克隆可验证。
- ZIP/Bundle 独立解压、构建、哈希校验通过。
- 用户已下载并保存 W0 交付物到本地。

### 风险

- 需求参数未冻结导致 W1/W3 返工。
- 备份仓公开、权限不足或首推失败。
- 任务级保存遗漏，导致沙盒重置后丢失单个任务成果。
- 旧代码/旧文档误入新基线。
- Supabase 生产库被误用。
- 设计源文件不可用导致 W1 视觉偏差。

### Git 备份安排

- 任务级（T0.1–T0.7）：每个任务完成即提交、推送 `origin`，并保存至 `TAPIN-SAVE/W0/tasks/T0.x/project`，标签 `backup-w0-t0.x-verified`。
- 阶段级（T0.8）：全部任务通过后，保存 `TAPIN-SAVE/W0/project`，标签 `backup-w0-verified`。
- 每个任务与阶段快照均须独立克隆、清单比对、SHA-256 校验、构建测试通过后才可标记 `verified`。
- 提交信息：任务级 `feat(w0-t0.x): ...`；阶段级 `backup(W0): project baseline and frozen plan`。
- 标签创建后禁止移动、覆盖、删除；禁止强推。
- 从远端独立克隆、校验、构建后，才允许关闭 W0。

### 完整项目下载交付要求

- `TAPIN-W0-full.zip`（完整项目，非差异）。
- `TAPIN-W0.bundle`（Git 全量历史）。
- `SHA256SUMS.txt`、`MANIFEST.sha256`、`FILELIST.txt`。
- `W0-STAGE-REPORT.md`、`W0-TEST-REPORT.md`、`W0-BACKUP-VERIFY.md`。
- 独立解压、清单比对、哈希校验、基础构建通过。
- 用户保存到 Windows 本地并确认后，才进入 W1。

## W1 — 视觉系统与前端工程基座

### 目标

把 Token v5、组件库、布局、动效与响应式基座落到可运行的 Web 壳；为后续业务页面提供唯一视觉与交互来源。

### 功能范围

- 语义 Token：色彩、字体、字阶、间距、圆角、阴影、层级、动效。
- 主题：浅色/深色；主题持久化。
- App Shell：导航收起/展开、页面容器、移动 Dock。
- 基础组件与业务容器：按钮、输入、卡片、列表、标签、对话框、Toast、空状态、错误状态。
- 路由骨架与 404/错误页。
- PWA 壳：manifest、图标、离线回退页、Service Worker 骨架。
- Token 预览页与视觉回归基线。

不包含：真实业务数据、学习/辞书/AI/房间逻辑。

### 技术方案

- CSS 变量 + 语义 Token；禁止私有色值。
- Framer Motion 使用统一 Motion Token。
- 组件采用 TypeScript + 可访问性属性。
- Playwright 截图做视觉回归；`prefers-reduced-motion` 分支。
- 响应式断点在 W1 冻结并写入 ADR。

### 文件和模块交付物

```text
packages/ui/src/tokens/        tokens.css + TS 镜像
packages/ui/src/components/    基础组件
packages/ui/src/layout/        AppFrame/Nav/Page
apps/web/src/app/              路由、主题、错误边界
apps/web/src/pages/            页面骨架
apps/web/public/               manifest、图标、离线页
docs/design/                   Token 与组件说明
docs/stages/W1-*.md
tests/visual/                  视觉回归
```

### 前置依赖

- W0 验收通过。
- Sketch/设计源文件权威版本确认。
- 字体可用性与授权确认。
- 断点与最小宽度决策。

### 测试要求

- 组件单测与关键交互测试。
- 390 / 768 / 1280 / 1920 四档截图无横向溢出。
- 浅色/深色主题切换持久化。
- 键盘导航、焦点可见、Dialog 焦点锁定。
- 减少动效模式下无强制位移动画。
- Token 审计：业务样式中私有色值为 0。

### 验收标准

- 所有页面骨架可导航；无业务数据。
- 组件在 Story/预览页可独立展示（若采用预览页，不引入额外框架）。
- 视觉回归基线通过用户抽查。
- `typecheck/lint/test/build` 通过。
- W1 备份、克隆验证、ZIP 下载与用户确认完成。

### 风险

- Sketch 与 Token v5 圆角/字号冲突。
- 字体缺失导致跨平台偏差。
- 桌面与 Android WebView 布局差异。
- 过度组件化导致后续业务适配成本。

### Git 备份安排

- 任务级：按 §0.1 对本阶段每个任务执行九步保存，标签 `backup-w1-t<m>-verified`。
- 主仓库提交并推送。
- `TAPIN-SAVE/W1/project` 全量快照。
- 标签 `backup-w1-verified`；不得移动或删除。

### 完整项目下载交付要求

- 完整 ZIP、Bundle、SHA256、MANIFEST、FILELIST。
- W1 阶段报告、测试报告、备份验证报告、视觉基线截图。
- 独立解压后执行构建与视觉冒烟。
- 用户保存确认后进入 W2。

## W2 — 账户、领域模型与数据库

### 目标

建立账户体系、完整领域模型、RLS 与迁移基线，为学习、辞书、同步、AI、房间、通知提供稳定的数据契约。

### 功能范围

- 邮箱注册/登录/找回/重置；匿名游客；游客升级；注销账号。
- 个人资料与设置基础项：昵称、时区、主题、账号标识。
- 核心 Schema：身份、内容、学习、笔记、自定义/隐藏、同步、AI、房间、通知。
- RLS 策略与权限矩阵。
- 仓储接口与 Dexie schema 占位。
- 小型、已授权的测试词库 fixture。
- 迁移重放与本地 Supabase 环境。

不包含：学习引擎、辞书 UI、AI 调用、通知投递、Android。

### 技术方案

- Supabase Auth + Postgres 17 + RLS。
- 新迁移从 `0001_init` 开始，不复制旧 SQL。
- 同步信封：`payload/version/server_seq/软删除`。
- 安全定义函数统一 `search_path`。
- 生成数据库类型供前端使用。
- 生产库禁止连接；开发使用独立项目或本地实例。

### 文件和模块交付物

```text
supabase/migrations/          身份/内容/学习/笔记/同步/AI/房间/通知
supabase/tests/               RLS 与迁移测试
packages/shared/src/schemas/  Zod 契约
packages/local-db/src/        Dexie schema 与仓储接口
apps/web/src/pages/auth/      认证页面
apps/web/src/pages/profile/   资料基础
apps/web/src/pages/settings/  设置基础
docs/architecture/db.md       数据字典与权限矩阵
docs/stages/W2-*.md
```

### 前置依赖

- W1 验收通过。
- 独立 Supabase 开发项目就绪。
- Auth 邮件模板、密码策略、匿名登录配置确认。
- 数据保留、注销清理范围确认。

### 测试要求

- 空库迁移重放成功；重复执行幂等。
- RLS 矩阵：本人可读写、他人拒绝、匿名拒绝、房间成员边界。
- 认证 E2E：注册、登录、游客、升级、找回、注销。
- 级联删除测试：注销后用户数据不可查。
- 类型检查与 schema 契约测试。

### 验收标准

- 所有核心表有 RLS 且测试覆盖。
- 未授权读写全部拒绝；服务端密钥不出现在客户端。
- 认证主流程可用；游客升级不丢数据。
- 生产库零写入；开发环境可重建。
- W2 备份、克隆验证、下载与用户确认完成。

### 风险

- RLS 漏配导致越权。
- 生产库误连。
- 匿名账号与升级合并复杂。
- Schema 过早固化导致后续迁移成本。

### Git 备份安排

- 任务级：按 §0.1 对本阶段每个任务执行九步保存，标签 `backup-w2-t<m>-verified`。
- 主仓库提交并推送。
- `TAPIN-SAVE/W2/project` 全量快照。
- 标签 `backup-w2-verified`。

### 完整项目下载交付要求

- 完整 ZIP、Bundle、SHA256、MANIFEST、FILELIST。
- 数据库字典、RLS 矩阵、迁移与认证测试报告。
- 独立解压后本地起库、重放迁移、执行 RLS 测试。
- 用户保存确认后进入 W3。

## W3 — 学习系统与复习引擎

### 目标

实现可独立验收的学习引擎：计划、队列、六类题型、评分、间隔、结算、结果与统计；先本地可用，不接云同步。

### 功能范围

- 学习计划：新词量、复习量、学习日、方向、启停。
- 会话：新学/复习/混合；6 题队列；提示、跳过、四档评分。
- 六类题型：卡片、四选一、拼写、听力、句子填空、混合。
- 评级：SSS+ 至 C；连击、正确率、错题/错词。
- 复习来源：到期、薄弱、错词、计划。
- 结算：正确率、用时、得分、错题、再练。
- 统计：7 天趋势、热力图、累计、连续天数、词表。
- 通知作答事件模型（仅数据契约，不接通知）。

不包含：完整辞书、笔记、AI、房间、跨设备同步、通知投递。

### 技术方案

- `packages/engine` 纯函数：输入状态 + 答案 → 评分/间隔/队列。
- 所有数值参数来自 W0 冻结配置，不得散落 UI。
- 随机种子可注入，测试可复现。
- Dexie 本地仓储；无网络依赖。
- 结算与事件追加写；已结算会话不可变。

### 文件和模块交付物

```text
packages/engine/src/           queue/rating/srs/settlement/questions
packages/engine/tests/         表驱动与属性测试
apps/web/src/features/study/   学习会话
apps/web/src/features/review/  复习队列
apps/web/src/features/plan/    学习计划
apps/web/src/features/stats/   统计
apps/web/src/pages/            home/study/review/plan/result/stats
tests/e2e/study.spec.ts
docs/engine/                   算法契约与参数表
docs/stages/W3-*.md
```

### 前置依赖

- W2 验收通过。
- W0 冻结全部算法参数与 B+ 以下规则。
- 已授权的测试词库 fixture。
- 时区与学习日边界定义。

### 测试要求

- 引擎表驱动测试覆盖所有评级与间隔分支。
- 属性测试：评分单调性、队列不重复、结算幂等。
- E2E：新学、复习、混合、跳过、提示、结算、再练。
- 离线：断网完成整场会话。
- 统计口径与结算数据一致。
- 时区跨日测试。

### 验收标准

- 引擎输出与冻结契约逐项一致。
- 已结算会话不可编辑；重复结算不重复计分。
- 通知作答不改变正式掌握度。
- 学习/复习/计划/结果/统计主流程通过。
- W3 备份、克隆验证、下载与用户确认完成。

### 风险

- 算法参数未冻结导致返工。
- 题型的听力/拼写评分规则不明确。
- 统计口径与产品预期不一致。
- 测试词库版权或质量不足。

### Git 备份安排

- 任务级：按 §0.1 对本阶段每个任务执行九步保存，标签 `backup-w3-t<m>-verified`。
- 主仓库提交并推送。
- `TAPIN-SAVE/W3/project` 全量快照。
- 标签 `backup-w3-verified`。

### 完整项目下载交付要求

- 完整 ZIP、Bundle、SHA256、MANIFEST、FILELIST。
- 算法契约、参数表、引擎测试与 E2E 报告。
- 独立解压后运行引擎测试与学习主流程冒烟。
- 用户保存确认后进入 W4。

## W4 — 词典系统

### 目标

交付版本化辞书内容、检索与词条体验，并把笔记、自定义词、隐藏词接入学习与辞书。

### 功能范围

- 词书目录、词书详情、等级/词性筛选、检索。
- 词条详情：释义、例句、相关词、TTS。
- 加入学习、加入笔记、隐藏/恢复。
- 笔记 CRUD、标签、搜索、词条关联。
- 自定义词 CRUD、标签、例句、导入/导出。
- 内容版本化与增量更新。

不包含：AI 生成词卡、房间、通知。

### 技术方案

- 内容构建流水线：源数据 → 校验 → 规范化 JSON → 索引分片 → 版本清单。
- 语料与用户数据分离；语料只读。
- 首屏不加载全量语料；按词书/首字母/搜索按需加载。
- 检索索引构建时可使用前缀/倒排；具体实现 W4 决定。
- TTS：Web Speech API；Android 走原生插件（W7 接入）。

### 文件和模块交付物

```text
packages/dictionary/src/       查询、索引、内容类型
packages/dictionary/scripts/   导入与校验
packages/dictionary/data/      已授权语料（按版本）
apps/web/src/features/dictionary/
apps/web/src/features/notes/
apps/web/src/features/custom/
apps/web/src/features/hidden/
apps/web/src/pages/            dictionary/word/notes/custom/hidden
docs/content/                  数据来源、授权、版本
docs/stages/W4-*.md
```

### 前置依赖

- W3 验收通过。
- 词书启用清单、语料来源与版权授权。
- 内容格式与质量标准。
- TTS 可用性确认。

### 测试要求

- 内容完整性：字段必填、ID 唯一、关联有效、版本可追溯。
- 检索：日文/英文/中文、假名、大小写、前缀与空结果。
- 词条详情与相关词正确。
- 笔记/自定义词/隐藏词 CRUD 与持久化。
- 隐藏词不进入学习队列。
- 导入/导出往返一致。
- 大语料加载不阻塞首屏。

### 验收标准

- 冻结的词书清单全部可浏览、检索、查看词条。
- 加入学习/笔记/隐藏与 W3 队列正确联动。
- 语料授权文件齐全；构建产物包含版本清单。
- 内容与检索测试通过。
- W4 备份、克隆验证、下载与用户确认完成。

### 风险

- 语料版权缺失。
- 19MB 级内容导致性能问题。
- 日语分词/假名检索质量。
- 导入格式不稳定。

### Git 备份安排

- 任务级：按 §0.1 对本阶段每个任务执行九步保存，标签 `backup-w4-t<m>-verified`。
- 主仓库提交并推送。
- `TAPIN-SAVE/W4/project` 全量快照。
- 标签 `backup-w4-verified`。

### 完整项目下载交付要求

- 完整 ZIP（含已授权语料）、Bundle、SHA256、MANIFEST、FILELIST。
- 内容来源与授权清单、检索测试报告。
- 独立解压后构建索引、执行检索与词条冒烟。
- 用户保存确认后进入 W5。

## W5 — Local-first 与数据同步

### 目标

把本地优先从“本地可用”提升为“离线可写、联网同步、多设备最终一致、冲突可追踪”。

### 功能范围

- Dexie 业务表、outbox、sync_meta、conflicts。
- 推送/拉取、`server_seq` 游标、墓碑。
- 冲突记录与 `server_wins`。
- 游客升级合并。
- 多标签页/多设备同步。
- 重试、退避、状态页。

不包含：AI、房间、通知、Android。

### 技术方案

- 单事务写业务表 + outbox。
- 批量推送 ≤50；幂等键；版本校验。
- 增量拉取按 `server_seq` 排序，事务应用。
- BroadcastChannel 选主。
- 服务端 RPC/安全定义函数负责变更流与冲突。
- 同步引擎可注入时钟与网络，便于测试。

### 文件和模块交付物

```text
packages/local-db/src/sync/     push/pull/conflict/retry
packages/local-db/src/outbox/
packages/local-db/src/schema/
supabase/migrations/            sync_changes/sync_conflicts/RPC
supabase/tests/sync/
apps/web/src/features/status/
tests/e2e/sync.spec.ts
docs/sync/                      同步协议与冲突矩阵
docs/stages/W5-*.md
```

### 前置依赖

- W4 验收通过。
- W2 同步表与 RLS 就绪。
- 冲突策略、退出登录清理策略确认。
- 多设备测试账号。

### 测试要求

- 离线写 → 联网推送 → 另一设备拉取。
- 冲突矩阵：同字段/不同字段/删除/版本落后。
- 重复推送幂等；重复拉取不重复。
- 游客升级合并；失败不清库。
- 多标签页不重复同步。
- 长时间离线后大批量同步。
- 同步中断/恢复不丢游标。

### 验收标准

- 断网可完成学习、笔记、辞书操作。
- 恢复网络后数据最终一致。
- 冲突记录可查，不静默丢失。
- 游客升级后数据完整。
- W5 备份、克隆验证、下载与用户确认完成。

### 风险

- 冲突语义不符合产品预期。
- 时钟偏移与版本竞争。
- IndexedDB 配额与大数据量。
- 多标签页重复写。

### Git 备份安排

- 任务级：按 §0.1 对本阶段每个任务执行九步保存，标签 `backup-w5-t<m>-verified`。
- 主仓库提交并推送。
- `TAPIN-SAVE/W5/project` 全量快照。
- 标签 `backup-w5-verified`。

### 完整项目下载交付要求

- 完整 ZIP、Bundle、SHA256、MANIFEST、FILELIST。
- 同步协议、冲突矩阵、离线/多设备测试报告。
- 独立解压后起本地 Supabase，执行同步与冲突测试。
- 用户保存确认后进入 W6。

## W6 — AI / CHAT

### 目标

交付安全的 AI 助手与共学房间：同源代理、密钥隔离、配额、房间 AI 调度与实时消息。

### 功能范围

- AI 多会话、归档、上下文、每日用量。
- 知识卡片：词条、相关词、语法、记忆、例句；四类语气。
- 房间：公开/私密、8 位码、成员、消息、已读、Realtime。
- 房间 AI 配置、触发、记忆、摘要、上下文快照、运行记录。
- 聊天搜索、房间导入/导出。
- 配额、限流、错误码、离线提示。

不包含：Android 通知、Web Push、支付。

### 技术方案

- 同源 `/api` 代理 + Edge Functions `ai-chat`、`chat-ai-config`、`room-ai-worker`。
- 用户 JWT + RLS + 房间角色双重校验。
- Vault 存房间 AI 密钥；表内仅存引用。
- 租约、幂等键、重试上限、运行状态机。
- Provider/Base URL 白名单；输入输出上限；日志脱敏。
- Realtime 仅订阅所属房间。

### 文件和模块交付物

```text
supabase/functions/ai-chat/
supabase/functions/chat-ai-config/
supabase/functions/room-ai-worker/
supabase/migrations/            AI/房间补充
apps/web/src/features/ai/
apps/web/src/features/rooms/
apps/web/src/pages/ai/ community/
tests/security/ai/
tests/e2e/rooms.spec.ts
docs/ai/                        威胁模型与配置
docs/stages/W6-*.md
```

### 前置依赖

- W5 验收通过。
- AI Provider、模型、额度、计费确认。
- `/api` 代理承载方式确认并完成最小验证。
- 房间 AI 产品策略与密钥提供。

### 测试要求

- 未登录/越权/非成员访问全部拒绝。
- 配额与限流生效；超限错误码明确。
- Prompt 注入用例不泄露系统提示或跨房间数据。
- 重复触发只执行一次；租约过期可恢复。
- 模型未配置/超时/失败路径安全降级。
- Realtime 消息与已读一致。
- 房间导入/导出往返。

### 验收标准

- 浏览器与构建产物中无模型密钥。
- 跨用户/跨房间访问测试全部拒绝。
- AI 主流程、房间主流程、房间 AI 主流程通过。
- 成本与用量可查询；失败不重复计费。
- W6 备份、克隆验证、下载与用户确认完成。

### 风险

- Provider 不可用或区域限制。
- Prompt 注入与数据隔离缺口。
- 成本失控。
- Realtime 规模与消息顺序。

### Git 备份安排

- 任务级：按 §0.1 对本阶段每个任务执行九步保存，标签 `backup-w6-t<m>-verified`。
- 主仓库提交并推送。
- `TAPIN-SAVE/W6/project` 全量快照。
- 标签 `backup-w6-verified`。

### 完整项目下载交付要求

- 完整 ZIP、Bundle、SHA256、MANIFEST、FILELIST。
- 威胁模型、安全测试、配额与房间测试报告。
- 独立解压后部署本地函数，执行安全与房间冒烟。
- 用户保存确认后进入 W7。

## W7 — Android 与 PC 通知系统

### 目标

交付 Android 应用壳与原生通知、TTS、深链，以及 PC Web Push 的订阅、投递、偏好与通知中心。

### 功能范围

- Android：Capacitor 壳、权限、频道、调度、开机/时区重排、点击深链、TTS。
- PC Web Push：VAPID、Service Worker、订阅、outbox/deliveries、定时投递、410 清理。
- 通知中心、偏好、勿扰、频控、单用户 5 设备。
- 通知快速作答；只记录事件，不改变正式掌握度。

不包含：FCM 远程推送（未确认）、iOS、应用商店发布（W8 决定）。

### 技术方案

- Capacitor Android + Kotlin 插件 `TapinNotification`、`TapinSpeech`。
- WorkManager/AlarmManager 调度；NotificationManager 展示。
- Web Push VAPID + `push-tick` + pg_cron。
- Service Worker `push`/`notificationclick`/`pushsubscriptionchange`。
- 统一通知偏好模型，平台差异在适配层。

### 文件和模块交付物

```text
apps/android/                  Capacitor 工程与签名配置模板
apps/android/plugins/          Notification/TTS 原生插件
apps/web/public/sw.js          Push 与缓存
apps/web/src/features/notifications/
apps/web/src/pages/notifications/
supabase/functions/push-tick/
supabase/migrations/           通知偏好/订阅/outbox/deliveries
tests/android/                 设备测试脚本
docs/notifications/            平台差异与验收矩阵
docs/stages/W7-*.md
```

### 前置依赖

- W6 验收通过（或 W3/W5 足够时并行评审）。
- Android 包名、签名、分发渠道确认。
- VAPID 密钥与生产域名确认。
- 浏览器矩阵、Android 版本矩阵确认。
- 通知文案与频控策略确认。

### 测试要求

- Android 13+ 权限允许/拒绝/永久拒绝。
- 通知调度在勿扰、单日上限、连续忽略下降频。
- 开机、时区变化、应用更新后重排。
- 点击通知进入正确页面并记录事件。
- Web Push 订阅、退订、410 清理、重复 endpoint 去重。
- 5 设备上限。
- 离线点击与联网后同步。
- TTS Web/Android 降级。

### 验收标准

- Android 与 PC 通知在冻结窗口内可投递。
- 通知作答不改变正式掌握度。
- 偏好、勿扰、频控、设备上限生效。
- 失效订阅被清理；无密钥进入客户端。
- W7 备份、克隆验证、下载与用户确认完成。

### 风险

- OEM 后台限制导致通知不准时。
- 精确闹钟权限被拒。
- Web Push 浏览器差异。
- 签名/分发未就绪。
- 通知文案与频控引发打扰。

### Git 备份安排

- 任务级：按 §0.1 对本阶段每个任务执行九步保存，标签 `backup-w7-t<m>-verified`。
- 主仓库提交并推送。
- `TAPIN-SAVE/W7/project` 全量快照。
- 标签 `backup-w7-verified`。

### 完整项目下载交付要求

- 完整 ZIP、Bundle、SHA256、MANIFEST、FILELIST。
- Android 构建产物或可复现构建说明、通知测试报告。
- 独立解压后构建 Web 与 Android，执行通知冒烟。
- 用户保存确认后进入 W8。

## W8 — 整体验收与正式交付

### 目标

完成全量回归、性能/安全/可访问性验收、生产部署、Android 交付、备份恢复演练与正式移交。

### 功能范围

- 全模块回归与缺陷清零（P0/P1）。
- 性能、兼容性、可访问性、安全测试。
- 生产环境部署与切换。
- Android 签名构建与分发。
- 备份恢复演练、最终快照与交付包。
- 运维文档、用户文档、已知限制。

不包含：新功能。

### 技术方案

- 发布流水线：typecheck → lint → unit → contract → e2e → build → deploy。
- 生产变更窗口、回滚方案、监控与告警。
- 恢复演练：从 `TAPIN-SAVE` 最新标签全新克隆、恢复、构建、测试。
- 交付包生成与 SHA-256 校验。

### 文件和模块交付物

```text
release/                       构建产物与校验
docs/release/                  发布说明、回滚、运维
docs/acceptance/               验收矩阵与报告
docs/stages/W8-*.md
deliverables/W8/               ZIP/Bundle/报告
```

### 前置依赖

- W0–W7 全部验收。
- 生产 Supabase 与环境切换方案确认。
- Android 签名、渠道、商店资料（如适用）。
- 旧数据迁移策略确认或明确不迁移。
- 用户最终验收人确定。

### 测试要求

- 全量单元/组件/契约/E2E/RLS/安全测试。
- PC 浏览器矩阵与 Android 设备矩阵。
- 性能预算与 19MB 语料加载。
- 断网/弱网/同步冲突/恢复。
- 备份全新克隆与恢复构建。
- 安全：密钥扫描、越权、AI 注入、通知伪造。

### 验收标准

- P0/P1 缺陷为 0；P2 有明确处理结论。
- 所有阶段验收项可追溯。
- 生产部署成功，回滚演练通过。
- Android 构建可安装、可升级、通知可用。
- W8 最终快照、标签、克隆验证、ZIP 下载全部通过。
- 用户完成最终下载与书面验收。

### 风险

- 生产切换回滚失败。
- 旧数据迁移范围不清。
- Android 分发审核。
- 监控不足导致线上问题发现延迟。
- 最终交付包与远端不一致。

### Git 备份安排

- 任务级：按 §0.1 对本阶段每个任务执行九步保存，标签 `backup-w8-t<m>-verified`。
- 主仓库最终提交并推送。
- `TAPIN-SAVE/W8/project` 全量快照。
- 标签 `backup-w8-verified`。
- 最终标签与阶段标签全部保留，禁止删除或移动。

### 完整项目下载交付要求

- 最终 ZIP、Git Bundle、SHA256、MANIFEST、FILELIST。
- 阶段报告、测试报告、备份验证报告、发布说明、运维手册。
- 独立解压、构建、测试、哈希校验全部通过。
- 用户保存最终本地副本并书面确认交付完成。

## 附录：阶段门禁与变更控制

### A. 任务级门禁（每个任务）

1. 任务测试通过，`git status` 检查无遗漏。
2. 密钥/敏感信息扫描 0 命中。
3. 独立提交并推送 `origin` 开发分支。
4. 全量快照至 `TAPIN-SAVE/W<n>/tasks/T<m>/project`，生成清单与 SHA-256。
5. 推送备份仓，独立克隆验证哈希与构建。
6. 打 `backup-w<n>-t<m>-verified` 标签并推送。
7. 更新 `TASK-REPORT.md`，记录提交 SHA、标签、文件数、哈希与测试结果。
8. 任一步失败，立即停止后续任务；不得以“本地已提交”代替“远端已验证”。

### B. 阶段级门禁（每阶段结束）

1. 本阶段全部任务级保存完成且可追溯。
2. 主仓提交并推送；阶段级快照 `TAPIN-SAVE/W<n>/project` 全量归档。
3. 独立克隆、恢复、清单/哈希比对、完整构建测试通过。
4. 打 `backup-w<n>-verified` 标签并推送。
5. 生成 ZIP、Bundle、SHA256、MANIFEST、FILELIST 与三份报告。
6. 用户下载到 Windows 本地并书面确认后才允许进入下一阶段。

### C. 通用约束

1. 标签创建后禁止移动、覆盖、删除；禁止强制推送。
2. ZIP 必须包含完整项目，不得只打包差异。
3. 已验证快照只能追加，返工使用 `W<n>-r2` 与新的修订标签。
4. 新增功能必须走变更请求，并说明对阶段范围、测试、备份的影响。

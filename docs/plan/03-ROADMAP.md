# TAPIN 重建路线图（W0–W8）

- 版本：v0.3（单包结构、前端先行、任务级持续备份）
- 日期：2026-12-01
- 原则一：每个任务完成即保存；前一阶段未完成阶段归档与用户本地确认，不得进入下一阶段
- 原则二：任一次任务保存必须是“远端推送成功 + 独立克隆验证通过”，否则不算已保存
- 原则三：W4 前端独立验收通过、API 契约冻结之前，不得开始 W5 后端正式建设与部署
- 每阶段均按“任务级保存（逐任务）→ 阶段级归档 → 独立克隆验证 → 完整下载 → 用户确认”闭环交付
- 三级保存制度与恢复流程详见 [05-STRUCTURE-BACKUP-DELIVERY.md](./05-STRUCTURE-BACKUP-DELIVERY.md)

## 0. 阶段总览

| 阶段 | 名称 | 核心产出 | 进入下一阶段的门禁 |
| --- | --- | --- | --- |
| W0 | 统一规范模板、工程基线、备份体系 | 模板与规范、前后端骨架、环境与备份工具链 | 规范评审通过；W0 备份与下载验收 |
| W1 | 前端设计系统、基础组件、路由框架 | Token、组件库、App Shell、路由、响应式与动效原语 | 视觉/组件/响应式验收；W1 备份 |
| W2 | 全部前端页面与模块重建 | PRD 全部页面、功能模块、Mock 仓储 | 页面覆盖率 100%；无真实后端依赖 |
| W3 | 全部前端交互、业务流程、动画与过渡 | 状态机、业务流程、表单、动效、边界状态 | 主流程可用；交互与动效验收 |
| W4 | 前端独立验收、Mock 流程验收、API 契约冻结 | 验收报告、E2E、视觉回归、OpenAPI 契约 v1.0 | 前端签字；契约冻结；**此前禁止后端建设** |
| W5 | Supabase 后端建设与部署 | Schema、RLS、Auth、Edge Functions、种子、dev/staging 部署 | 契约覆盖 100%；RLS/迁移/函数测试通过 |
| W6 | 前后端联调、Local-first、AI / CHAT | 远程仓储、Dexie、outbox、同步、AI、房间 | 离线/冲突/多设备/安全验收 |
| W7 | Android 原生通知及 PC Web Push | Capacitor Android、原生通知、TTS、Web Push | 真机与浏览器矩阵验收 |
| W8 | 整体验收与正式交付 | 全量回归、安全、性能、发布、恢复演练、最终交付包 | 用户最终验收；W8 备份与下载确认 |

## 0.1 开发顺序硬约束

1. **前端先行**：W1–W4 只做前端；W2/W3 使用 Mock 数据与仓储接口，不连接真实 Supabase。
2. **后端后置**：W4 前端验收签字、API 契约冻结后，W5 才能创建后端资源与部署。
3. **契约驱动**：W5 后端以 W4 冻结的 `docs/api/openapi.yaml` 与 `src/contracts` 为唯一实现依据；契约变更必须升版本并登记。
4. **联调独立**：W6 才允许把 Mock 仓储替换为远程仓储，并引入 Local-first 同步与 AI 实接。
5. **通知最后接入**：W7 才建立 Capacitor Android 工程；不引入 iOS 配置。
6. **统一结构**：单包项目，根目录 `package.json` 管理全部依赖；**不采用 npm workspaces / Monorepo**。
7. **统一配置**：根目录 `tsconfig.json`、`.prettierrc.json`；不得再出现 `tsconfig.base.json`、`prettier.config.cjs`。
8. **统一断点**：320px、390px、768px、1440px 四档验收。

## 0.2 三级保存制度（全阶段强制）

| 级别 | 触发时机 | 保存位置 | 标签 | 是否可覆盖 |
| --- | --- | --- | --- | --- |
| 任务级 | 每个任务完成 | `TAPIN-SAVE/W<n>/tasks/T<m>/project` | `backup-w<n>-t<m>-verified` | 否 |
| 阶段级 | 阶段全部任务完成 | `TAPIN-SAVE/W<n>/project` | `backup-w<n>-verified` | 否 |
| 用户本地 | 阶段交付时 | 用户 Windows 本地 | — | 由用户自行管理 |

### 0.2.1 任务划分

每个阶段启动时把范围拆成可独立验收的任务，编号 `W<n>-T<m>`，在阶段报告中冻结；任务粒度要求：可在单个工作周期完成、有明确测试、可独立恢复。W0 任务清单见 04，其余阶段按下表执行。

| 阶段 | 任务级保存点 |
| --- | --- |
| W0 | T0.1 统一规范模板与仓库基线、T0.2 前端骨架、T0.3 后端与契约占位、T0.4 需求与设计冻结、T0.5 备份工具链、T0.6 环境模板、T0.7 质量门禁；T0.8 阶段归档；T0.9 用户确认 |
| W1 | T1.1 Token 与主题、T1.2 基础组件、T1.3 App Shell 与导航、T1.4 路由框架、T1.5 响应式与可访问性、T1.6 动效原语、T1.7 组件展台与视觉验收 |
| W2 | T2.1 Mock 数据与仓储层、T2.2 账户与设置页面、T2.3 首页与计划、T2.4 学习/复习/结果/统计、T2.5 辞书/词条/笔记/自定义/隐藏、T2.6 AI 与共学房间、T2.7 通知中心与诊断、T2.8 页面覆盖审计 |
| W3 | T3.1 交互状态机与表单、T3.2 学习答题流程、T3.3 辞书/笔记/自定义流程、T3.4 AI/房间流程、T3.5 通知与设置流程、T3.6 动效与页面过渡、T3.7 边界状态与错误恢复 |
| W4 | T4.1 前端验收矩阵、T4.2 Mock E2E、T4.3 视觉回归、T4.4 可访问性与性能、T4.5 API 契约冻结、T4.6 契约测试与签字 |
| W5 | T5.1 Supabase 环境与项目、T5.2 Schema 与迁移、T5.3 Auth 与 RLS、T5.4 核心数据 API、T5.5 AI/房间/推送函数、T5.6 种子数据与夹具、T5.7 后端测试、T5.8 dev/staging 部署 |
| W6 | T6.1 远程仓储替换、T6.2 Dexie 与本地事务、T6.3 outbox/增量/冲突、T6.4 AI/CHAT 实接、T6.5 房间与 Realtime、T6.6 联调 E2E、T6.7 离线/性能/可观测性 |
| W7 | T7.1 Capacitor Android 工程、T7.2 原生通知、T7.3 TTS 与后台、T7.4 Web Push、T7.5 深链/动作/偏好、T7.6 设备矩阵 |
| W8 | T8.1 全量回归、T8.2 安全与 RLS 复核、T8.3 性能与可访问性、T8.4 发布与回滚、T8.5 恢复演练、T8.6 最终归档与下载、T8.7 用户验收 |

### 0.2.2 每个任务的九步保存流程

1. 执行该任务对应测试（单元/契约/构建，按任务定义）。
2. `git status` 检查工作区，确认无遗漏的有效文件、无临时文件。
3. 扫描密钥、`.env`、Token、私钥；命中即停止。
4. 创建独立提交，信息含阶段与任务编号，如 `feat(w0-t0.2): scaffold app shell`。
5. 推送 `origin` 对应开发分支，记录提交 SHA。
6. 用 `git archive` 将该提交导出为 `TAPIN-SAVE/W<n>/tasks/T<m>/project` 全量快照。
7. 生成 `FILELIST.txt`、`MANIFEST.sha256`、`SNAPSHOT.json`、`TASK-REPORT.md`。
8. 推送备份仓提交，在独立临时目录克隆该提交，完成四维验证（见 0.2.3）。
9. 验证通过后创建 `backup-w<n>-t<m>-verified` 标签并推送；更新任务保存报告。

### 0.2.3 四维备份验证

| 维度 | 验证内容 | 通过标准 |
| --- | --- | --- |
| 1. 文件与哈希 | `FILELIST` 数量、路径、`MANIFEST.sha256` | 文件数一致，哈希 100% 匹配，无缺失/多余 |
| 2. Git 与远端历史 | 提交 SHA、标签指向、远端 ref、父子关系 | 标签指向目标提交；远端可查；历史未被改写 |
| 3. 独立克隆恢复 | 全新目录克隆后直接使用 `project/` | 不依赖本地缓存即可得到完整项目 |
| 4. 构建与测试 | `npm ci`、`typecheck`、`lint`、`test`、`build` | 全部通过；结果写入任务报告 |

四维缺一不可；只通过其中一项不得标记“远端已验证保存”。

### 0.2.4 例外与边界

- 任务未产生源码修改时，仍须提交任务报告与恢复元数据，不得为制造提交而改代码。
- 任务级快照一经 `verified` 标签固化，不得被后续任务覆盖、修改或删除。
- 任务级保存失败时立即停止后续任务，按 05 的失败处理规则执行；不得只报告“本地已提交”。
- 任务级保存不能替代阶段级归档；阶段级归档不能替代用户本地下载确认。
- 完整快照不得改为差异备份；容量压力通过压缩、分片和容量评审解决。

## 0.3 完整性检查矩阵

| 检查项 | 落点 | 状态 |
| --- | --- | --- |
| 产品需求完整保留 | 01 PRD 第 5–8 节；本文件 W2 页面清单 | 保留 |
| 统一规范模板为第一项工作 | W0-T0.1 | 已前置 |
| 前端覆盖全部页面、交互、动画 | W2-T2.1–T2.8、W3-T3.1–T3.7 | 已覆盖 |
| 前端验收早于后端部署 | W4 门禁 → W5 | 已锁定 |
| 后端依据前端 API 契约建设 | W4-T4.5 → W5-T5.4 | 已锁定 |
| Android 与 PC Web 通知保留 | W7 | 保留 |
| 三级备份贯穿所有任务 | 0.2、各阶段 Git 备份安排 | 强制 |
| 单包结构与根配置 | 0.1、05 第 2 节 | 已统一 |

## W0 — 统一规范模板、工程基线、备份体系

### 目标

建立全新项目的统一规范模板与可构建基线，先冻结“怎么建”，再开始任何业务实现；同时打通任务级/阶段级备份与下载链路。

### 功能范围

- 根目录单包工程配置与模板：`package.json`、`tsconfig.json`、`.prettierrc.json`、ESLint、Vite、目录约定、命名规范。
- 前端最小可运行骨架、后端目录占位、环境模板、文档冻结。
- 备份/快照/验证/打包工具链与第一次演练。
- 不实现任何业务页面、领域逻辑、数据库迁移或通知功能。

### 技术方案

- npm 单包；React 18 + Vite + TypeScript strict；不使用 workspaces。
- 路由壳与 AppFrame 占位；Token 只建立文件结构与最小变量，不做完整组件库。
- Supabase 仅保留 `supabase/config.toml`、空 `migrations/`、空 `functions/` 与约定文档。
- `src/contracts` 建立目录与错误信封草案；W4 才冻结。
- 备份使用 `git archive` 全量导出；验证使用独立克隆 + 四维校验。

### 文件和模块交付物

```text
package.json  package-lock.json  tsconfig.json  .prettierrc.json
eslint.config.js  vite.config.ts  index.html  .env.example
src/main.tsx  src/app/  src/pages/  src/components/
src/styles/  src/motion/  src/lib/  src/contracts/
supabase/config.toml  supabase/migrations/.gitkeep  supabase/functions/.gitkeep
docs/plan/  docs/adr/  docs/product/  docs/design/  docs/api/  docs/ops/
tools/backup/{preflight,snapshot,verify,package}.sh
```

W0 不创建 `src/features` 业务模块，`src/` 总行数控制在 600 行以内。

### 前置依赖

- 用户批准本规划与 W0 方案。
- C1–C3 已裁定：单包、四档断点、根配置文件。
- `TAPIN-SAVE` 已改为 private 并获用户确认；允许首次推送 W0 源码。
- 新 Supabase 开发项目已创建，或明确 W0 仅做目录占位。

### 测试要求

- `npm ci && npm run verify`（typecheck + lint + test + build）通过。
- 320/390/768/1440 四档无横向滚动与破版。
- 备份演练：制造临时仓库，完成任务级与阶段级快照、克隆、哈希、构建；篡改文件必须被检出。
- 密钥扫描 0 命中；`git status` 干净。

### 验收标准

- 根配置齐全，无 workspaces、无 `apps/`、无 `packages/`、无 iOS 配置。
- `src/features` 不存在或为空；无业务页面。
- 三份规范模板（目录、命名、提交/备份）可执行。
- W0 阶段标签与 W0 下载包通过用户确认。

### 风险

- 规范模板反复变更导致返工 → W0 结束冻结，变更走 ADR。
- 备份仓 public/权限未验证 → 首次任务推送即真实验证，失败即停。
- 过早引入业务代码 → `src/` 行数与目录审查卡门禁。

### Git 备份安排

- T0.1–T0.7 每个任务完成后执行九步保存，标签 `backup-w0-t0.1-verified` … `backup-w0-t0.7-verified`。
- 阶段完成后保存 `W0/project`，标签 `backup-w0-verified`。
- `verified` 标签不可移动、不可删除。

### 完整项目下载交付要求

生成 `TAPIN-W0-full.zip`、`TAPIN-W0.bundle`、`SHA256SUMS.txt`、`MANIFEST.sha256`、`FILELIST.txt`、`W0-STAGE-REPORT.md`、`W0-TEST-REPORT.md`、`W0-BACKUP-VERIFY.md`、`W0-TASK-INDEX.md`；独立解压、校验、构建后交付，用户确认保存到 Windows 本地。

## W1 — 前端设计系统、基础组件、路由框架

### 目标

把视觉 Token 与交互规范落成可复用设计系统和应用骨架，为 W2 全页面实现提供唯一组件来源。

### 功能范围

- Token v5、主题、字体、间距、圆角、阴影、断点。
- 基础组件与业务无关布局组件；App Shell、导航、移动 Dock、页面容器。
- 路由框架、错误边界、加载与空状态骨架。
- 动效原语与 reduced-motion 支持。
- 不实现具体业务页面内容。

### 技术方案

- CSS Variables + TypeScript Token 双入口，禁止组件私有色值。
- Framer Motion 预设与 Token 对齐；页面过渡在 W3 组合。
- 四档断点：320 / 390 / 768 / 1440。
- 组件展台页 `/_design` 仅开发环境可用，不进入产品导航。

### 文件和模块交付物

```text
src/styles/tokens.css  src/styles/theme.css
src/motion/tokens.ts  src/motion/presets.ts
src/components/ui/{Button,Input,Select,Checkbox,Radio,Switch,Card,Sheet,Dialog,Toast,Tabs,Tag,Progress,EmptyState,Skeleton}
src/components/layout/{AppFrame,NavBar,SideNav,MobileDock,PageContainer}
src/app/{App.tsx,providers.tsx,error-boundary.tsx}
src/app/router.tsx  src/pages/_design/
```

### 前置依赖

- W0 完成并通过阶段门禁。
- 视觉 Token v5 权威版本确认；字体授权明确。

### 测试要求

- 组件单测与交互测试；键盘可达、焦点可见。
- 四档断点截图；无横向滚动。
- `prefers-reduced-motion` 下无强制动画。

### 验收标准

- 所有基础组件具备默认/hover/focus/active/disabled/loading/error 状态。
- 页面不出现硬编码色值与任意间距。
- 导航与路由骨架可用；404/错误边界生效。

### 风险

- Token 与旧视觉审计冲突 → 以权威 Sketch/Token 为准并记录 ADR。
- 组件过度设计 → 只实现 W2 页面实际需要的原语。

### Git 备份安排

- T1.1–T1.7 逐任务保存，标签 `backup-w1-t1.1-verified` … `backup-w1-t1.7-verified`。
- 阶段标签 `backup-w1-verified`；阶段归档不可省略。

### 完整项目下载交付要求

同 W0 结构，输出 `TAPIN-W1-full.zip`、`TAPIN-W1.bundle`、校验文件、`W1-STAGE-REPORT.md`、`W1-TEST-REPORT.md`、`W1-BACKUP-VERIFY.md`、`W1-TASK-INDEX.md`，用户确认后关闭。

## W2 — 全部前端页面与模块重建

### 目标

用 Mock 数据完成 PRD 全部页面与功能模块，形成可点击、可浏览、响应式完整的纯前端产品。

### 功能范围

- 全部路由页面：欢迎/认证、首页、计划、学习、复习、结果、统计、辞书、词书详情、词条、笔记、自定义词、隐藏词、AI、房间列表、房间聊天、通知中心、个人资料、设置、诊断、404。
- 每个页面的加载、空、错误、无权限状态骨架。
- Mock 仓储与固定数据集；页面不发起真实网络请求。
- 不实现 W3 的完整交互状态机、不做后端、不做通知原生接入。

### 技术方案

- 页面只编排；业务 UI 放 `src/features`；数据经 `src/data/repositories` 接口。
- `src/data/mock` 提供确定性数据；时间、ID、随机数可注入，保证截图稳定。
- 词典大语料按需加载占位，不把 19MB 级数据打进首屏。
- 四档断点逐页验收。

### 文件和模块交付物

```text
src/pages/{welcome,auth,home,plan,study,review,result,stats,dictionary,word,notes,custom,hidden,ai,community,notifications,profile,settings,status,not-found}
src/features/{auth,home,plan,study,review,stats,dictionary,notes,custom-words,ai-chat,rooms,notifications,settings}
src/data/repositories/*.ts  src/data/mock/*.ts  src/contracts/*.ts
docs/product/page-coverage.csv
```

### 前置依赖

- W1 设计系统与路由框架通过验收。
- PRD 页面清单与 Mock 数据口径确认；词书清单可用于占位数据。

### 测试要求

- 每个路由可直达、可刷新、无控制台错误。
- 页面覆盖率对照 `page-coverage.csv` 为 100%。
- 四档断点截图；关键页面无布局溢出。
- 网络面板确认 0 个 Supabase 请求。

### 验收标准

- PRD 第 6 节全部页面存在且可导航。
- 所有列表、详情、表单具备 Mock 数据与空/错状态。
- 不出现“敬请期待”式缺失页面（明确非范围项除外）。

### 风险

- 页面范围蔓延 → 以 PRD 页面表为唯一清单。
- Mock 与未来契约漂移 → W2 即按 `src/contracts` 类型建模。

### Git 备份安排

- T2.1–T2.8 逐任务保存，标签 `backup-w2-t2.1-verified` … `backup-w2-t2.8-verified`。
- 阶段标签 `backup-w2-verified`。

### 完整项目下载交付要求

输出 `TAPIN-W2-full.zip`、Bundle、校验文件、阶段/测试/备份验证报告与任务索引；用户本地确认后关闭。

## W3 — 全部前端交互、业务流程、动画与过渡

### 目标

把 W2 的静态页面变成可完整操作的业务流程，并统一动效、反馈与异常处理。

### 功能范围

- 学习/复习完整流程：选题、作答、判定、反馈、下一题、结算。
- 辞书检索、词条操作、笔记 CRUD、自定义词导入导出、隐藏/恢复。
- 登录/游客/设置表单校验与流程。
- AI 会话与房间的 Mock 交互流程。
- 通知中心操作、深链跳转占位。
- 页面过渡、列表动效、按压/悬停反馈、reduced-motion。
- 边界状态：断网提示、重试、重复提交、空数据、权限不足。

### 技术方案

- 交互逻辑用可测试的 reducer/状态机，不散落在 JSX。
- 学习引擎纯函数放 `src/domain`，W3 用 Mock 会话驱动。
- 动效严格使用 `src/motion` Token；页面过渡 560ms、组件 360ms、导航 380ms、按压 90ms、悬停 240ms。
- 表单统一校验与错误展示；禁止重复提交。

### 文件和模块交付物

```text
src/domain/{srs,rating,queue,question,scoring}.ts
src/features/*/state/*.ts  src/features/*/components/*.tsx
src/features/study/flow/  src/features/dictionary/flow/
src/motion/transitions.ts  src/components/feedback/
src/lib/{validation,retry,network-status}.ts
```

### 前置依赖

- W2 页面与 Mock 仓储完成。
- 学习算法候选参数在 W3 前确认或明确采用候选值。

### 测试要求

- 学习主流程 E2E：新学、复习、混合、结算、再练。
- 辞书/笔记/自定义词 CRUD 流程测试。
- 动画关闭时功能不受影响；无布局抖动。
- 所有按钮具备可用反馈，无死按钮。

### 验收标准

- PRD 关键流程全部可走通，状态可恢复。
- 动效符合 Token；无超时、无阻塞式动画。
- 错误、空、加载、离线状态均有明确 UI。

### 风险

- 交互状态爆炸 → 状态机集中管理并补测试。
- 动效过度 → 只使用预设，不做逐页自定义。

### Git 备份安排

- T3.1–T3.7 逐任务保存，标签 `backup-w3-t3.1-verified` … `backup-w3-t3.7-verified`。
- 阶段标签 `backup-w3-verified`。

### 完整项目下载交付要求

输出 `TAPIN-W3-full.zip`、Bundle、校验文件与三份报告、任务索引；用户确认后关闭。

## W4 — 前端独立验收、Mock 流程验收、API 契约冻结

### 目标

在不依赖后端的前提下完成前端正式验收，并冻结后端唯一实现依据；这是启动 W5 的硬门槛。

### 功能范围

- 全页面、全流程、四档断点、可访问性、性能预算验收。
- Mock E2E 与视觉回归基线。
- API 契约：认证、用户资料、计划、学习会话、复习、统计、辞书、笔记、自定义/隐藏词、AI、房间、通知、同步、错误信封、分页、幂等。
- 契约测试与签字；不部署后端。

### 技术方案

- `docs/api/openapi.yaml` 为 HTTP 契约权威；`src/contracts` 为前端类型权威；两者由契约测试比对。
- 统一错误信封：`code`、`message`、`details`、`requestId`。
- 同步协议定义 push/pull 信封、版本号、冲突标记与幂等键。
- 验收证据：截图、E2E 报告、Lighthouse 结果、契约版本号。

### 文件和模块交付物

```text
docs/api/openapi.yaml  docs/api/CONTRACT.md  docs/api/CHANGELOG.md
src/contracts/{auth,profile,plan,study,review,stats,dictionary,notes,ai,rooms,notifications,sync}.ts
tests/e2e/mock/*.spec.ts  tests/contract/*.spec.ts
docs/stages/W4-ACCEPTANCE.md  docs/stages/W4-CONTRACT-FREEZE.md
```

### 前置依赖

- W3 全部交互完成。
- 产品、设计、前端三方验收人确定。

### 测试要求

- 全路由 E2E 通过；关键流程录制或截图存档。
- 契约测试通过；无未登记字段。
- 四档断点与 reduced-motion 全量检查。
- 首屏与辞书加载达到 W0 预算。

### 验收标准

- 页面覆盖率 100%，主流程 100% 可走通。
- 契约版本标记 `v1.0.0` 并签字；未签字不得进入 W5。
- 后端代码与部署数量为 0。

### 风险

- 契约冻结后频繁变更 → 变更必须升版本并评估返工。
- 前端验收拖延 → 以 PRD 与验收矩阵为唯一标准，不做无限打磨。

### Git 备份安排

- T4.1–T4.6 逐任务保存，标签 `backup-w4-t4.1-verified` … `backup-w4-t4.6-verified`。
- 阶段标签 `backup-w4-verified`；契约冻结提交需单独记录 SHA。

### 完整项目下载交付要求

输出 `TAPIN-W4-full.zip`、Bundle、校验文件、`W4-STAGE-REPORT.md`、`W4-TEST-REPORT.md`、`W4-BACKUP-VERIFY.md`、`W4-TASK-INDEX.md`，并附契约冻结文件；用户确认后关闭。

## W5 — Supabase 后端建设与部署

### 目标

严格按 W4 冻结契约建设 Supabase 后端，部署到开发/预发环境，为 W6 联调提供真实服务。

### 功能范围

- 新 Supabase 项目与环境划分；数据库 Schema、迁移、索引。
- Auth（邮箱 + 匿名游客）、RLS、角色与权限。
- 核心数据 API/RPC、Edge Functions、Vault、pg_cron。
- 种子数据、测试夹具、后端测试。
- 部署 dev/staging；**不接入生产真实用户数据**。

### 技术方案

- Postgres + RLS 全覆盖；迁移只新增，不修改已应用迁移。
- Edge Functions：`ai-chat`、`chat-ai-config`、`room-ai-worker`、`push-tick`。
- 所有函数默认 `verify_jwt=true`，内部再做资源级校验；服务端密钥只存 Vault/Secrets。
- 契约测试直接对照 `docs/api/openapi.yaml`。

### 文件和模块交付物

```text
supabase/config.toml  supabase/migrations/*.sql
supabase/functions/{ai-chat,chat-ai-config,room-ai-worker,push-tick}/
supabase/seed.sql  supabase/tests/{rls,contract,functions}/
docs/backend/{schema,rls,functions,environments}.md
docs/stages/W5-DEPLOY.md
```

### 前置依赖

- W4 验收签字与契约 v1.0.0 冻结（硬门槛）。
- 新 Supabase 项目与 dev/staging 环境可用；密钥由用户提供。
- 语料授权与种子数据范围确认。

### 测试要求

- 迁移从空库可重复执行。
- RLS 多用户隔离测试：越权读写全部失败。
- 契约测试覆盖 100% 已冻结端点。
- Edge Functions 鉴权、限流、超时、幂等测试。
- dev/staging 部署后可健康检查。

### 验收标准

- Schema/RLS/函数与契约一致，无未登记端点。
- 无真实生产数据；无密钥进入仓库。
- 部署文档可让第三方复现。

### 风险

- 契约理解偏差 → 契约测试先于实现。
- RLS 漏洞 → 多角色矩阵测试与审计。
- 环境混用 → 项目分离、密钥分离、连接串不跨环境。

### Git 备份安排

- T5.1–T5.8 逐任务保存，标签 `backup-w5-t5.1-verified` … `backup-w5-t5.8-verified`。
- 阶段标签 `backup-w5-verified`。

### 完整项目下载交付要求

输出 `TAPIN-W5-full.zip`、Bundle、校验文件、阶段/测试/备份验证报告、任务索引；用户确认后关闭。

## W6 — 前后端联调、Local-first、AI / CHAT

### 目标

把已验证前端接到真实后端，建立本地优先数据层与同步机制，完成 AI 与共学房间实接。

### 功能范围

- Mock 仓储替换为远程仓储；环境配置与错误映射。
- Dexie schema、本地事务、outbox、增量拉取、冲突合并、游客升级。
- AI 通用对话、知识卡片、配额；房间 AI、Realtime 消息。
- 离线、重连、多设备一致性；可观测性与成本告警。

### 技术方案

- 写路径：本地事务 + outbox，UI 立即更新，后台推送。
- 冲突：字段级版本/时间戳，服务端权威；冲突进入可诊断日志。
- AI 只经同源 `/api`；密钥不进入前端；输入输出过滤与限流。
- Realtime 仅用于房间与必要实时状态，不作为全量数据同步通道。

### 文件和模块交付物

```text
src/data/db/*.ts  src/data/repositories/remote/*.ts
src/data/sync/{outbox,pull,push,conflict}.ts
src/ai/{client,prompts,guard}.ts  src/features/ai-chat/  src/features/rooms/
supabase/functions/ai-chat/  supabase/functions/room-ai-worker/
docs/stages/W6-INTEGRATION.md  tests/e2e/integration/*.spec.ts
```

### 前置依赖

- W5 后端在 dev/staging 可用并通过验收。
- AI Provider 与 `/api` 代理方案确定；Vault 密钥配置完成。
- 旧生产库禁止用于联调。

### 测试要求

- 断网学习、恢复联网、自动重试、幂等。
- 双设备同步与冲突矩阵。
- 游客升级不丢数据。
- AI 越权、超限、注入、敏感内容测试。
- 房间多用户 Realtime 与房间 AI 租约测试。

### 验收标准

- 核心学习流程离线可用，联网后一致。
- 无重复写入、无静默丢数据。
- AI 安全用例全部通过；成本与配额可观测。

### 风险

- 同步复杂度失控 → 先单设备闭环，再多设备。
- AI 成本/滥用 → 配额、限流、告警、白名单。
- 联调掩盖契约问题 → 契约测试持续运行。

### Git 备份安排

- T6.1–T6.7 逐任务保存，标签 `backup-w6-t6.1-verified` … `backup-w6-t6.7-verified`。
- 阶段标签 `backup-w6-verified`。

### 完整项目下载交付要求

输出 `TAPIN-W6-full.zip`、Bundle、校验文件、三份报告与任务索引；用户确认后关闭。

## W7 — Android 原生通知及 PC Web Push

### 目标

在已联调完成的应用上接入 Android 原生通知与 PC Web Push，保持“通知即学习入口”，不引入 iOS。

### 功能范围

- Capacitor Android 工程、签名与构建配置（仅 Android）。
- 本地通知调度、通知动作、深链、TTS、后台限制降级。
- PC PWA Web Push：VAPID、Service Worker、订阅管理、`push-tick` 投递。
- 勿扰、频控、偏好、通知中心联动。
- 设备与浏览器矩阵验收。

### 技术方案

- Android 使用 Capacitor + 原生通知/TTS 插件桥；远程推送默认不启用，若启用需单独 ADR。
- Web Push 仅 HTTPS；Service Worker 与站点同源。
- 通知作答只记录轻量事件，不回写正式掌握度。
- 所有平台差异隔离在 `src/platform`。

### 文件和模块交付物

```text
android/  capacitor.config.ts
src/platform/android/{notifications,tts}.ts  src/platform/web/{push,sw}.ts
public/sw.js  public/manifest.webmanifest
supabase/functions/push-tick/
docs/stages/W7-NOTIFICATIONS.md  tests/device/*.md
```

### 前置依赖

- W6 联调完成。
- Android 包名、签名、分发渠道确认；Web Push 浏览器矩阵确认。
- 通知文案与频控策略确认。

### 测试要求

- Android 真机/模拟器：权限、调度、点击、深链、TTS、重启后行为。
- PC Chrome/Edge：订阅、投递、点击、退订、权限拒绝。
- 勿扰与频控边界；通知作答不改掌握度。
- 无 iOS 工程、无 iOS 配置。

### 验收标准

- Android 与 PC 通知均可送达并正确跳转。
- 权限拒绝/不支持时有降级与说明。
- 设备矩阵报告完整。

### 风险

- Android 后台限制 → WorkManager 降级与厂商适配。
- Web Push 兼容差异 → 明确支持矩阵与站内通知降级。
- 通知打扰 → 默认保守频控，用户可关闭。

### Git 备份安排

- T7.1–T7.6 逐任务保存，标签 `backup-w7-t7.1-verified` … `backup-w7-t7.6-verified`。
- 阶段标签 `backup-w7-verified`。

### 完整项目下载交付要求

输出 `TAPIN-W7-full.zip`、Bundle、校验文件、三份报告、任务索引与设备矩阵报告；用户确认后关闭。

## W8 — 整体验收与正式交付

### 目标

完成全量回归、安全与性能复核、正式发布与最终归档，交付可恢复、可下载、可验收的完整项目。

### 功能范围

- 全量功能回归、跨端一致性、RLS/安全复核。
- 性能、可访问性、兼容性、离线恢复。
- 生产环境发布与回滚预案；旧数据策略（如适用）。
- 备份恢复演练、最终阶段归档、完整下载包。
- 不新增产品功能。

### 技术方案

- 发布前冻结代码；生产迁移只通过评审脚本执行。
- 备份恢复演练从 TAPIN-SAVE 独立克隆并构建。
- 最终交付包包含完整项目、Bundle、校验文件与全部报告。

### 文件和模块交付物

```text
docs/stages/W8-ACCEPTANCE.md  docs/stages/W8-RELEASE.md
docs/ops/{runbook,rollback,recovery}.md
releases/W8/{TAPIN-W8-full.zip,TAPIN-W8.bundle,SHA256SUMS.txt,...}
```

### 前置依赖

- W7 通过验收。
- 生产环境、域名、证书、Android 发布材料就绪。
- 用户确认发布窗口与数据策略。

### 测试要求

- 全量回归与关键 E2E 通过。
- 安全扫描、依赖审计、RLS 复核通过。
- 性能预算达标；恢复演练通过。
- 下载包独立解压、哈希、构建全部通过。

### 验收标准

- 所有阶段任务标签与阶段标签齐全，无缺失。
- 最终包与远端快照一致。
- 用户完成本地保存并书面确认。

### 风险

- 发布窗口风险 → 回滚预案与灰度。
- 最终包与远端不一致 → 以标签克隆结果为准重新打包。
- 旧数据迁移风险 → 单独评审，不与功能发布捆绑。

### Git 备份安排

- T8.1–T8.7 逐任务保存，标签 `backup-w8-t8.1-verified` … `backup-w8-t8.7-verified`。
- 最终阶段标签 `backup-w8-verified`；此标签为最终交付基线。

### 完整项目下载交付要求

输出 `TAPIN-W8-full.zip`、`TAPIN-W8.bundle`、`SHA256SUMS.txt`、`MANIFEST.sha256`、`FILELIST.txt`、`W8-STAGE-REPORT.md`、`W8-TEST-REPORT.md`、`W8-BACKUP-VERIFY.md`、`W8-TASK-INDEX.md`；用户确认后项目关闭。

## 附录 A：阶段门禁与变更控制

1. 任务门禁：九步保存未完成，不得开始下一任务。
2. 阶段门禁：任务标签齐全、阶段归档验证通过、下载包交付并获用户确认。
3. W4 硬门禁：前端验收未签字或契约未冻结，不得创建 W5 后端资源。
4. W5 硬门禁：后端未通过契约与 RLS 测试，不得进入 W6 联调。
5. 变更控制：已冻结的需求/契约/Token 变更必须记录 ADR、升版本、评估返工与备份影响。
6. 返工：使用 `W<n>-r2` 目录与 `backup-w<n>-verified-r2` 标签；不得覆盖旧快照。

## 附录 B：阶段依赖关系

```text
W0 → W1 → W2 → W3 → W4 ──(前端验收+契约冻结)──→ W5 → W6 → W7 → W8
```

任何阶段未完成阶段归档与用户下载确认，箭头不得前进。

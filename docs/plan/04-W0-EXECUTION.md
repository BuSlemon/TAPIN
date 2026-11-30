# TAPIN W0 详细实施方案

> 阶段：W0 — 统一规范模板、工程基线、备份体系
> 状态：规划稿 v0.3（单包结构、前端先行、任务级持续备份，未执行）
> 上游文档：[01-PRD.md](./01-PRD.md)、[02-ARCHITECTURE.md](./02-ARCHITECTURE.md)、[03-ROADMAP.md](./03-ROADMAP.md)

---

## 0. 边界声明

W0 只建立**可复现的工程基线**与**可验证的备份体系**，不实现任何业务功能。

- 不复制、不 cherry-pick、不 merge 旧分支（`origin/trae/agent-*`）中的任何实现代码。
- 不复用旧数据库迁移脚本、旧测试报告、旧构建产物。
- 旧资料仅以 `docs/plan/01-PRD.md` 中 A/B/C/D 级证据的形式进入新项目。
- W0 结束时，`src/` 中只允许存在最小可运行壳（路由 + 首页占位 + 设计 Token），不得出现业务模块。
- **任务级保存为强制项**：W0 的 T0.1–T0.7 每个任务完成后，必须先完成“提交 → 推送 → 全量快照 → 独立克隆校验 → `backup-w0-t0.x-verified` 标签”，才允许开始下一个任务。

---

## 1. 目标

1. 先建立统一规范模板：单包目录、根配置、命名与提交规范，再搭建任何工程骨架。
2. 建立全新 Git 基线：干净的提交链、明确的 `.gitignore`、无历史实现残留。
3. 建立前端工程骨架：React 18 + Vite + TypeScript 可 `dev` / `build` / `lint` / `test`。
4. 建立后端占位：Supabase 本地配置模板（不含真实密钥）、迁移目录空壳、Edge Functions 目录空壳、契约目录占位。
5. 冻结需求与设计基线：PRD、架构、路线图、Token、页面清单纳入版本控制并打基线标签。
6. 建立备份与交付工具链：`tools/backup/` 四个脚本可执行、可自检。
7. 完成 T0.1–T0.7 每个任务的“远端已验证保存”，并在阶段末完成一次完整归档与恢复演练。

**退出定义**：W0 验收清单（§12）全部通过，且用户已在 Windows 本地保存 W0 交付包并明确确认。

---

## 2. 范围

### 2.1 包含

| 类别 | 内容 |
| --- | --- |
| 仓库 | 全新基线提交、分支策略、提交规范、`.gitignore`、`.gitattributes`、`LICENSE` 决策位 |
| 前端 | Vite + React 18 + TS 严格模式、路由空壳、全局样式与 Token、错误边界、PWA manifest 占位 |
| 后端 | `supabase/config.toml` 模板、空迁移目录、空 Edge Functions 目录、RLS 约定文档占位（不写策略） |
| 文档 | PRD / 架构 / 路线图 / W0 方案 / 目录与备份交付制度；`CHANGELOG.md`；`docs/adr/0001-fresh-baseline.md` |
| 设计 | `tokens.css`、`tokens.ts`、`motion.ts`（仅 Token 与预设，不含组件） |
| 工具链 | ESLint、Prettier、Vitest、`tsc --noEmit`、`npm run verify`（聚合检查） |
| 备份 | `tools/backup/` 四脚本 + 使用说明；TAPIN-SAVE 目录规范落地检查 |
| 交付 | W0 ZIP、Git Bundle、SHA256SUMS、MANIFEST、FILELIST、阶段报告、测试报告、备份验证报告 |

### 2.2 不包含

- 账户、登录、Supabase 真实项目创建与连接。
- Dexie 表结构、同步协议实现、任何业务页面。
- AI、房间、通知、词典数据导入。
- 图标库、组件库全量实现（属 W1）。
- iOS 相关配置与产物。
- 任何真实密钥、Token、生产环境 URL。

---

## 3. 前置条件

### 3.1 阻塞项（必须由用户确认后才能执行 W0）

| 编号 | 事项 | 当前状态 | 需要的动作 |
| --- | --- | --- | --- |
| P1 | 备份仓库可见性 | `TAPIN-SAVE` 为 **public** | 用户决定是否改为 private；阶段快照含全量源码 |
| P2 | 备份推送权限 | API 显示 `admin=true`，但**未实际 push 验证** | 用户授权后由 W0 首次推送验证，或以只读方式确认 |
| P3 | 主仓库推送目标 | 当前分支 `trae/agent-OsnrdV`，`main` 仍为 `070541f` | 确认 W0 基线提交落在 `main` 并推送 `origin` |
| P4 | 新 Supabase 项目 | 尚未创建；旧 `cafe` 项目含真实用户数据，禁止复用 | W5 前创建 dev / staging 项目；W0 只需目录占位 |
| P5 | 产品待确认项 Q1–Q10 | 见 PRD §11 | W0 冻结前逐项确认或明确标注"按候选基线执行" |
| P6 | 视觉 Token 终审 | v5 已提取，来源为旧实现 | 用户确认作为 W1 唯一基线 |

### 3.2 非阻塞项

- TRAE 沙盒部署地址（W1 再确定）。
- Android 签名证书（W7 前）。
- VAPID 密钥对（W7 前）。

---

## 4. 任务分解

### T0.1 统一规范模板与仓库基线（0.5 天）

- 从 `main`（`070541f`）建立 W0 工作分支 `w0/baseline`。
- 确认工作区无旧实现文件；`docs/plan/` 为唯一新增规划内容。
- 建立单包根配置：`package.json`（`private: true`，无 `workspaces`）、`tsconfig.json`、`.prettierrc.json`、`eslint.config.js`。
- 建立规范模板：`docs/standards/structure.md`（单包目录）、`naming.md`（文件/组件/路由命名）、`commits.md`（Conventional Commits + 任务号）、`backup.md`（三级保存摘要）。
- 写入 `.gitattributes`（`* text=auto eol=lf`，二进制白名单）。
- 建立 `CHANGELOG.md`（Keep a Changelog 格式，首条 `[W0]`）。
- 建立 `docs/adr/0001-fresh-baseline.md`，记录“不继承旧代码、采用单包结构”的决策与理由。

**验收**：`git log --oneline` 中 W0 提交的父提交为 `070541f`，树中无旧业务代码；根目录无 `apps/`、`packages/`、`tsconfig.base.json`、`prettier.config.cjs`、`workspaces` 字段。

### T0.2 前端工程骨架（1 天）

- 在 T0.1 根配置基础上补齐 `package.json` 脚本：`dev` / `build` / `preview` / `lint` / `format:check` / `typecheck` / `test` / `verify`。
- `vite.config.ts`：`@` 别名、PWA 插件占位、构建目标 `es2020`。
- `tsconfig.json` + `tsconfig.node.json`：`strict: true`、`noUncheckedIndexedAccess`（根配置已在 T0.1 建立，此处只补 Vite 相关项）。
- `index.html`、`src/main.tsx`、`src/App.tsx`、`src/router/index.tsx`（仅 `/` 与 404）。
- `src/styles/tokens.css`、`src/styles/global.css`、`src/motion/tokens.ts`、`src/motion/presets.ts`。
- `src/components/AppErrorBoundary.tsx`、`src/lib/env.ts`（读取并校验 `VITE_*`，缺失时给出可读错误）。
- `public/manifest.webmanifest` 占位（名称、主题色、图标占位说明，不含生成图片）。

**验收**：`npm run build` 成功；首页在 320px / 390px / 768px / 1440px 下无横向滚动；`npm run typecheck` 0 错误。

### T0.3 后端占位（0.5 天）

- `supabase/config.toml`（本地 CLI 模板，`project_id = "tapin-local"`）。
- `supabase/migrations/.gitkeep`、`supabase/functions/.gitkeep`。
- `src/contracts/.gitkeep`、`docs/api/CONVENTIONS.md`（错误信封、分页、幂等、版本号草案；W4 冻结）。
- `docs/backend/conventions.md`：迁移命名 `YYYYMMDDHHMMSS_slug.sql`、禁止在迁移中写密钥、RLS 默认拒绝。
- 不创建任何远程资源，不部署函数。

**验收**：目录结构存在；`supabase/` 下无密钥；文档说明可执行。

### T0.4 需求与设计冻结（1 天）

- 将 `docs/plan/01–05` 纳入版本控制。
- 生成 `docs/plan/FREEZE.md`：冻结版本号 `v1.0.0`、冻结日期、Q1–Q10 结论表、变更流程。
- 生成 `docs/design/tokens-reference.md`：Token 表 + 使用规则 + 禁止硬编码清单。
- 生成 `docs/product/pages.csv`：页面 ID、路由、模块、阶段、状态（由 PRD §6 导出，作为 W1 路由清单输入）。

**验收**：`FREEZE.md` 中每个 Q 项都有"已确认 / 按候选基线 / 推迟到 Wn"三种状态之一，无空项。

### T0.5 备份与交付工具链（1 天）

`tools/backup/` 四个脚本，全部 `set -euo pipefail`，默认 dry-run，需显式 `--apply` 才写远端：

| 脚本 | 职责 |
| --- | --- |
| `preflight.sh` | 校验工作区干净、当前分支、远端存在、`backup` 未被改写、无密钥文件被跟踪 |
| `snapshot.sh` | `git archive` 导出指定提交到 `TAPIN-SAVE/W<n>/tasks/T<m>/project`（阶段归档时导出到 `W<n>/project`），生成 `FILELIST.txt` 与 `MANIFEST.sha256` |
| `verify.sh` | 在临时目录独立克隆标签，完成四维验证：文件哈希、Git 历史、独立恢复、构建测试，输出 `BACKUP-VERIFY.md` |
| `package.sh` | 生成 ZIP、`git bundle --all`、`SHA256SUMS`、阶段报告模板填充 |

四维验证必须分别记录，缺一不可：

1. 文件清单与 SHA-256 完整性。
2. Git 提交、标签和远端历史验证。
3. 独立克隆后的项目恢复验证。
4. 构建、类型检查和测试验证。

大文件与容量约束：
- 单文件超过 50MB 告警，超过 100MB 禁止入库；`snapshot.sh` 必须检测并列出。
- 语料/音频按 ≤20MB 分片、压缩后入库；不得用 submodule、LFS 指针或外部链接替代快照内容。
- 备份仓超过 2GB 告警、超过 5GB 停止新增快照并提交容量评审；**不得改为差异备份**。
- 大型二进制若无法压缩，须先取得用户书面同意调整存储方案，再继续。

约束：
- 任一脚本检测到 `--force` 语义、远端非快进、标签已存在时**直接失败退出**。
- 快照只包含被 Git 跟踪的文件（由 `git archive` 保证），天然排除 `node_modules`、`dist`、`.env`。
- 脚本自身不读取、不打印任何凭据。

**验收**：在临时仓库做一次完整演练（不触碰 TAPIN-SAVE），四脚本全部成功；人为改一个文件后 `verify.sh` 必须失败。

### T0.6 环境模板（0.5 天）

- `.env.example`：仅列键名与说明（`VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`、`VITE_APP_ENV` 等），值为空。
- `docs/ops/environments.md`：dev / prod 隔离规则；禁止把 service role key 放入前端；密钥只存 Supabase Vault 或平台环境变量。
- `.gitignore` 增补：`.env.*`（保留 `.env.example`）、`supabase/.temp/`、`*.bundle`、`releases/`。

**验收**：`git check-ignore` 对 `.env.local`、`releases/W0/x.zip` 返回忽略；`.env.example` 可被跟踪。

### T0.7 测试与质量门禁（0.5 天）

- Vitest 配置 + 1 个冒烟测试（渲染首页占位、断言标题）。
- ESLint flat config，规则集最小可用，禁止 `any` 显式逃逸。
- `npm run verify` = `typecheck && lint && test -- --run && build`。

**验收**：`npm run verify` 全绿；故意引入类型错误时 `verify` 失败。

### T0.8 W0 备份与交付（1 天）

按 [05-STRUCTURE-BACKUP-DELIVERY.md](./05-STRUCTURE-BACKUP-DELIVERY.md) 执行十步流程，产出 W0 全部交付物，并提供可下载附件。

### T0.9 用户确认（等待）

用户下载并保存 W0 交付包到 Windows 本地，回复确认后 W0 关闭，进入 W1。

---

### 4.1 每个任务的保存卡（T0.1–T0.7 通用）

每个任务结束前逐项勾选，缺一不可：

```text
[ ] 1. 任务测试通过（命令与结果写入 TASK-REPORT.md）
[ ] 2. git status 检查，确认无遗漏文件、无临时文件
[ ] 3. 密钥扫描 0 命中（.env / token / private key / service_role）
[ ] 4. 独立提交，信息含阶段与任务号，如 feat(w0-t0.2): scaffold web shell
[ ] 5. 推送 origin 对应开发分支，记录 commit SHA
[ ] 6. git archive 导出到 TAPIN-SAVE/W0/tasks/T0.x/project
[ ] 7. 生成 FILELIST.txt / MANIFEST.sha256 / SNAPSHOT.json
[ ] 8. 推送备份仓；独立临时目录克隆该提交并校验清单与 SHA-256
[ ] 9. 克隆副本中执行 npm ci && npm run verify
[ ] 10. 打 backup-w0-t0.x-verified 标签并推送
[ ] 11. 更新 TASK-REPORT.md 与任务保存索引
```

- 任务无源码修改时，仍提交任务报告与恢复元数据，不制造无意义代码改动。
- 任一步失败：停止后续任务，保留工作区，不强推、不删标签，输出最后成功保存点与恢复方法。

## 5. 仓库与分支策略

| 项目 | 规则 |
| --- | --- |
| 主开发仓库 | `origin` = `https://github.com/BuSlemon/TAPIN`，不改写、不替换 |
| 备份仓库 | `backup` = `https://github.com/BuSlemon/TAPIN-SAVE.git`，只写快照，不在此开发 |
| 基线 | `main` 从 `070541f` 快进到 W0 基线提交，不 merge 任何旧分支 |
| 阶段分支 | `w<n>/<scope>`，例：`w0/baseline`、`w1/design-system` |
| 合并 | 阶段验收通过后快进合并到 `main`，`main` 始终保持可构建 |
| 标签（主仓） | `w0-baseline`、`w1-baseline` …（轻量语义标签，标明阶段提交） |
| 任务标签（备份仓） | `backup-w0-t0.1-verified` … `backup-w0-t0.7-verified`，每个任务一个，**创建后不可移动、不可删除** |
| 阶段标签（备份仓） | `backup-w0-verified` … `backup-w8-verified`，**创建后不可移动、不可删除** |
| 旧分支 | 只读证据，禁止 merge / rebase / 作为备份依据 |

**提交规范**：Conventional Commits，`feat|fix|docs|chore|refactor|test|build|ci|perf`，scope 用模块名（`w0`、`auth`、`srs`、`dict`、`sync`、`ai`、`notify`、`ui`）。

---

## 6. 文件级交付物（W0）

```
/workspace
├── .gitattributes
├── .gitignore
├── .env.example
├── CHANGELOG.md
├── README.md                      # 项目简介 + 快速开始 + 文档索引
├── LICENSE                        # 待用户确认（默认占位说明，不擅自选协议）
├── package.json
├── package-lock.json
├── index.html
├── vite.config.ts
├── tsconfig.json
├── tsconfig.node.json
├── eslint.config.js
├── .prettierrc.json
├── public/
│   └── manifest.webmanifest
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── router/index.tsx
│   ├── components/AppErrorBoundary.tsx
│   ├── lib/env.ts
│   ├── contracts/.gitkeep
│   ├── motion/tokens.ts
│   ├── motion/presets.ts
│   ├── styles/tokens.css
│   ├── styles/global.css
│   └── test/smoke.test.tsx
├── supabase/
│   ├── config.toml
│   ├── migrations/.gitkeep
│   └── functions/.gitkeep
├── docs/
│   ├── plan/01-PRD.md … 05-STRUCTURE-BACKUP-DELIVERY.md
│   ├── plan/FREEZE.md
│   ├── standards/{structure,naming,commits,backup}.md
│   ├── api/CONVENTIONS.md
│   ├── adr/0001-fresh-baseline.md
│   ├── backend/conventions.md
│   ├── design/tokens-reference.md
│   ├── ops/environments.md
│   ├── ops/recovery.md             # 沙盒重置/异常中断恢复流程
│   ├── stages/W0-task-index.md     # 任务保存索引（SHA/标签/文件数/哈希）
│   └── product/pages.csv
├── tools/backup/
│   ├── preflight.sh
│   ├── snapshot.sh
│   ├── verify.sh
│   ├── package.sh
│   └── README.md
└── releases/                      # 本地生成，Git 忽略
    └── W0/…
```

**W0 代码量约束**：`src/**` 总行数 ≤ 600（不含 Token 文件），不出现 `features/` 业务目录。

---

## 7. 工具链与版本锁定

| 项 | 版本策略 |
| --- | --- |
| Node.js | 22 LTS（`.nvmrc` 固定） |
| 包管理器 | npm，提交 `package-lock.json` |
| React / ReactDOM | 18.x |
| Vite | 6.x |
| TypeScript | 5.x（`strict`） |
| Framer Motion | 11.x |
| Dexie | 4.x（W0 仅安装，不建表） |
| supabase-js | 2.x（W0 仅安装） |
| Vitest / Testing Library | 最新稳定，锁定于 lockfile |

规则：所有依赖必须写入 `package.json` 并锁定；不得使用 `latest`；新增依赖需在阶段报告中说明用途与体积影响。

---

## 8. 需求与设计冻结

1. **冻结对象**：PRD、架构、路线图、Token、页面清单。
2. **冻结版本**：`v1.0.0`，写入 `FREEZE.md` 并打主仓标签 `w0-baseline`。
3. **变更控制**：冻结后任何需求变更必须新增 `docs/plan/CHANGELOG.md` 条目，注明影响阶段、是否返工、是否影响已验收快照。
4. **已验收快照不受变更影响**：需求变更只影响当前及后续阶段，禁止回写已打 `backup-w*-verified` 标签的内容。
5. **证据分级**：任何从旧项目提取的参数，在 PRD 中必须标注 A/B/C/D 级；C/D 级不得直接作为验收依据。

---

## 9. 密钥与环境边界

- 仓库内允许：键名、示例值、密钥获取步骤。
- 仓库内禁止：真实 URL 中的项目 ref、anon key、service role key、AI API Key、VAPID 私钥、GitHub Token。
- `tools/backup/preflight.sh` 内置扫描：匹配 `eyJhbGciOi`、`service_role`、`sbp_`、`ghp_`、`sk-` 等模式，命中即中止。
- 若历史中曾提交密钥，不得仅靠删除文件解决；需在阶段报告中登记并轮换。

---

## 10. 备份脚本设计要点

| 检查 | 失败行为 |
| --- | --- |
| 工作区存在未提交改动 | 中止，提示先提交 |
| 当前分支与声明阶段不符 | 中止，需 `--stage W0 --branch w0/baseline` 显式匹配 |
| `backup` 远端缺失或 URL 不符 | 中止 |
| 快照目录已存在 | 中止（已验证快照不可覆盖）；仅允许写入全新的 `tasks/T<m>` |
| 任务或阶段标签已存在 | 中止（不可移动） |
| 未生成任务报告或清单 | 中止，不得推送不完整快照 |
| `git push` 需要 `--force` | 中止 |
| 哈希不一致 | 中止并输出差异清单 |

**验证后置标签**：
- 快照推送后先不贴标签；在独立临时目录**按提交 SHA** 克隆，完成清单、SHA-256 与构建校验。
- 校验通过后，再在同一提交打 `backup-w0-t0.x-verified`（任务）或 `backup-w0-verified`（阶段）并推送。
- 标签一旦创建即冻结，不得移动或删除；验证失败时不打标签，保留已推送提交用于排查，修正后以新任务号/修订号重做。
- 若 `verified` 之后发现缺陷：不修改该快照，新增 `W0-r2`（阶段）或下一任务修订，并在报告中说明原因与差异。

---

## 11. 测试要求

| 层级 | W0 内容 | 通过标准 |
| --- | --- | --- |
| 静态 | `tsc --noEmit`、ESLint | 0 error |
| 单元 | 1 个冒烟测试 | 通过 |
| 构建 | `vite build` | 产物生成，无警告升级为错误 |
| 结构 | 目录与文件清单核对 | 与 §6 一致 |
| 安全 | 密钥模式扫描 | 0 命中 |
| 备份 | 快照 → 克隆 → 哈希 → 构建 | 全部一致 |
| 响应式 | 320 / 390 / 768 / 1440 | 无横向滚动、无遮挡 |

W0 不进行业务功能测试；任何"学习/词典/AI/通知可用"的结论均不得出现在 W0 报告中。

---

## 12. 验收清单

- [ ] 根目录仅 `package.json`、`tsconfig.json`、`.prettierrc.json`；无 `workspaces`、`apps/`、`packages/`、`tsconfig.base.json`、`prettier.config.cjs`
- [ ] 未创建远程 Supabase 资源、未部署任何 Edge Function
- [ ] T0.1–T0.7 每个任务的 `TASK-REPORT.md` 均记录四维验证结果
- [ ] `main` 基线提交父节点为 `070541f`，树中无旧业务代码
- [ ] T0.1–T0.7 每个任务均存在 `W0/tasks/T0.x/project`、`MANIFEST.sha256`、`TASK-REPORT.md`
- [ ] T0.1–T0.7 对应标签 `backup-w0-t0.x-verified` 均存在，且独立克隆校验通过
- [ ] 任务级保存索引 `docs/stages/W0-task-index.md` 完整记录 SHA、标签、文件数、哈希、测试结果
- [ ] `npm ci && npm run verify` 在干净克隆中通过
- [ ] `src/` 行数 ≤ 600，无 `features/` 业务目录
- [ ] 设计 Token 与 PRD/架构文档一致，无硬编码颜色散落
- [ ] `.env.example` 无真实值；密钥扫描 0 命中
- [ ] `docs/plan/FREEZE.md` 无空项
- [ ] `tools/backup/` 四脚本演练通过，篡改检测有效
- [ ] TAPIN-SAVE 存在 `W0/project` 全量快照 + `MANIFEST.sha256` + `FILELIST.txt`
- [ ] 独立克隆 `backup-w0-verified` 后哈希 100% 一致
- [ ] 独立克隆可完成基础构建
- [ ] ZIP / Bundle / SHA256SUMS / 三份报告齐全
- [ ] 用户已保存到 Windows 本地并书面确认

---

## 13. Git 备份与下载步骤（W0 实例）

```bash
# 1. 每个任务（T0.1–T0.7）重复执行
git switch w0/baseline
git add -A && git commit -m "feat(w0-t0.2): scaffold web shell"
git push origin w0/baseline
COMMIT=$(git rev-parse HEAD)

tools/backup/preflight.sh --stage W0 --task T0.2
tools/backup/snapshot.sh --stage W0 --task T0.2 --commit "$COMMIT"

cd ../TAPIN-SAVE
git add W0/tasks/T0.2
git commit -m "backup(w0-t0.2): full snapshot @ $(echo "$COMMIT" | cut -c1-7)"
git push backup HEAD:main

# 2. 按提交 SHA 独立克隆，校验清单/哈希/构建
tools/backup/verify.sh --stage W0 --task T0.2 --commit "$COMMIT"

# 3. 验证通过后再打任务标签
git tag -a backup-w0-t0.2-verified -m "W0 T0.2 verified"
git push backup backup-w0-t0.2-verified

# 4. 全部任务完成后执行阶段级归档
tools/backup/snapshot.sh --stage W0 --commit "$(git rev-parse HEAD)"
git add W0/project W0/*.sha256 W0/FILELIST.txt W0/SNAPSHOT.json
git commit -m "backup(W0): full stage snapshot"
git push backup HEAD:main
tools/backup/verify.sh --stage W0 --commit "$(git rev-parse HEAD)"
git tag -a backup-w0-verified -m "W0 verified"
git push backup backup-w0-verified

# 5. 打包交付
tools/backup/package.sh --stage W0
```

> 首次执行前，`TAPIN-SAVE` 必须已由用户改为 Private；未确认前不得上传任何项目源码。

详细命令、目录布局与失败处理见 [05-STRUCTURE-BACKUP-DELIVERY.md](./05-STRUCTURE-BACKUP-DELIVERY.md)。

---

## 14. 风险

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 备份仓为 public | 全量源码公开 | 用户改为 private 并确认后，才推送首个任务快照 |
| 推送权限未实测 | 首次推送可能失败 | 首个任务 push 即真实验证，失败即停并上报 |
| 沙盒易失 | 未备份即丢工作 | 每完成一个任务即提交并做任务级快照 |
| 任务级保存被跳过 | 重置后丢失单个任务成果 | 保存卡逐项勾选；阶段门禁核对标签清单 |
| 规划文档未经评审 | 错误冻结 | W0 冻结前用户逐项确认 Q1–Q10 |
| 旧参数被误当需求 | 范围膨胀 | PRD 证据分级 + 冻结清单 |
| 备份仓被误开发 | 快照污染 | 备份仓只允许 `tools/backup/` 写入；人工操作需在报告中登记 |

---

## 15. W0 未决项

1. TAPIN-SAVE 是否转 private（P1）。
2. 备份仓首次推送的授权方式（P2）。
3. W0 基线是否直接以 `main` 承载（P3）。
4. `LICENSE` 选择（私有 / MIT / 其他）。
5. Q1–Q10 的产品结论（见 PRD §11）。
6. 是否需要在 W0 即建立 GitHub Actions CI（当前计划为 W1）。

# TAPIN 项目结构、任务级持续备份、阶段归档与完整下载交付制度

- 版本：v0.3（单包结构、前端先行、三级保存）
- 适用范围：W0–W8 全部阶段与阶段内全部任务
- 关联：[03-ROADMAP.md](./03-ROADMAP.md)、[04-W0-EXECUTION.md](./04-W0-EXECUTION.md)
- 核心目标：即使沙盒重置、会话中断或环境丢失，也能从最近一次“远端已验证”的任务保存点恢复
- 结构裁定：单包项目，根目录 `package.json`；不使用 npm workspaces / Monorepo；根目录 `tsconfig.json`、`.prettierrc.json`
- 顺序裁定：W4 前端验收与 API 契约冻结完成后，才允许 W5 后端建设与部署

| 级别 | 触发 | 保存位置 | 标签 |
| --- | --- | --- | --- |
| 任务级 | 每个任务完成 | `W<n>/tasks/T<m>.<k>/project` | `backup-w<n>-t<m>.<k>-verified` |
| 阶段级 | 阶段全部任务完成 | `W<n>/project` | `backup-w<n>-verified` |
| 用户本地 | 阶段交付 | 用户 Windows 本地 | — |

三级缺一不可：任务级不能替代阶段级，阶段级不能替代用户本地确认。

---

## 1. 主开发仓库目录结构

目标形态（W8 完成时）：

```
TAPIN/
├── README.md
├── CHANGELOG.md
├── LICENSE
├── .gitignore
├── .gitattributes
├── .env.example
├── .nvmrc
├── package.json
├── package-lock.json
├── index.html
├── vite.config.ts
├── tsconfig.json
├── eslint.config.js
├── .prettierrc.json
├── public/
│   ├── manifest.webmanifest
│   └── icons/                      # W1
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── router/                     # 路由表与守卫
│   ├── app/                        # providers、启动引导、错误边界
│   ├── pages/                      # 路由级页面（W2）
│   ├── features/
│   │   ├── auth/                   # W2/W3
│   │   ├── home/                   # W2/W3
│   │   ├── plan/                   # W2/W3
│   │   ├── study/                  # W2/W3
│   │   ├── review/                 # W2/W3
│   │   ├── stats/                  # W2/W3
│   │   ├── dictionary/             # W2/W3
│   │   ├── notes/                  # W2/W3
│   │   ├── custom-words/           # W2/W3
│   │   ├── ai-chat/                # W2/W3 Mock；W6 实接
│   │   ├── rooms/                  # W2/W3 Mock；W6 实接
│   │   ├── notifications/          # W2/W7
│   │   └── settings/               # W2/W7
│   ├── domain/                     # 纯领域模型与规则（无 React、无 IO；W3）
│   ├── data/
│   │   ├── mock/                   # Mock 仓储（W2/W3）
│   │   ├── db/                     # Dexie schema（W6）
│   │   ├── repositories/           # 仓储接口 + 本地/远程实现（W2 接口，W6 远程）
│   │   ├── sync/                   # outbox、拉取、冲突（W6）
│   │   └── remote/                 # supabase 客户端（W6）
│   ├── contracts/                  # API 契约类型（W2 草案，W4 冻结）
│   ├── ai/                         # 提示词、安全过滤、调用封装（W6）
│   ├── platform/                   # web（W1）/ android（W7）适配层
│   ├── components/                 # 设计系统与跨模块组件（W1 起）
│   ├── styles/                     # tokens.css、global.css
│   ├── motion/                     # tokens、presets
│   ├── lib/                        # env、logger、时间、id
│   └── test/                       # 测试工具与冒烟
├── supabase/                       # W5 起建设
│   ├── config.toml
│   ├── migrations/
│   └── functions/
│       ├── ai-chat/
│       ├── chat-ai-config/
│       ├── room-ai-worker/
│       └── push-tick/
├── android/                        # W7 首次建立 Capacitor Android 工程
├── docs/
│   ├── plan/                       # 01–05 + FREEZE.md
│   ├── standards/                  # 结构、命名、提交、备份模板
│   ├── api/                        # OpenAPI 契约与冻结记录（W4）
│   ├── adr/
│   ├── product/
│   ├── design/
│   ├── backend/
│   ├── ops/                        # 环境、恢复、备份操作手册
│   └── stages/                     # Wn 阶段报告与任务保存索引
├── tools/
│   └── backup/                     # preflight/snapshot/verify/package
└── releases/                       # 本地生成，Git 忽略
```

**分层依赖规则**：`features → domain/data/ai ← platform`；`domain` 不得反向依赖 `features`；`src/data/remote` 是唯一允许出现 supabase-js 的位置（Edge Functions 之外）。

---

## 2. 命名规范

| 对象 | 规范 | 示例 |
| --- | --- | --- |
| 阶段目录（备份仓） | `W0`–`W8` | `W5/` |
| 阶段快照内项目目录 | 固定 `project` | `W5/project/` |
| 任务目录（备份仓） | `W<n>/tasks/T<m>.<k>` | `W5/tasks/T5.2/` |
| 任务快照内项目目录 | 固定 `project` | `W5/tasks/T5.2/project/` |
| 任务标签（备份仓） | `backup-w<n>-t<m>.<k>-verified` | `backup-w5-t5.2-verified` |
| 阶段标签（备份仓） | `backup-w<n>-verified` | `backup-w5-verified` |
| 阶段标签（主仓） | `w<n>-baseline` | `w5-baseline` |
| 阶段分支 | `w<n>/<scope>` | `w6/sync-engine` |
| 任务提交（主仓） | `<type>(w<n>-t<m>.<k>): <summary>` | `feat(w6-t6.3): implement outbox` |
| 任务备份提交 | `backup(w<n>-t<m>.<k>): full snapshot @ <sha7>` | `backup(w5-t5.2): full snapshot @ a1b2c3d` |
| 阶段备份提交 | `backup(w<n>): full stage snapshot @ <sha7>` | `backup(w5): full stage snapshot @ a1b2c3d` |
| 迁移文件 | `YYYYMMDDHHMMSS_slug.sql` | `20260301120000_init_domain.sql` |
| Edge Function | kebab-case | `room-ai-worker` |
| React 组件 | PascalCase 文件 | `StudyCard.tsx` |
| 非组件模块 | kebab-case | `sync-engine.ts` |
| 交付包 | `TAPIN-W<n>-full.zip`、`TAPIN-W<n>.bundle` | — |
| 报告 | `TASK-REPORT.md`、`W<n>-STAGE-REPORT.md` 等 | — |

---

## 3. 快照包含与排除

### 3.1 必须包含

- 全部被 Git 跟踪的源码、配置、文档、脚本。
- `package-lock.json`（保证可复现安装）。
- `supabase/migrations/**`、`supabase/functions/**`。
- `.env.example`（仅键名）。
- 任务报告（放在 `W<n>/tasks/T<m>.<k>/`，不放进 `project/`）。
- 阶段报告与测试报告（放在 `W<n>/` 根，不放进 `project/`）。

### 3.2 必须排除

| 项 | 原因 |
| --- | --- |
| `node_modules/`、`.pnpm-store/` | 体积，可由 lockfile 重建 |
| `dist/`、`build/`、`coverage/` | 构建产物，非源码 |
| `.env`、`.env.local`、`.env.*.local` | 密钥 |
| `supabase/.temp/`、`.branches/` | 本地状态 |
| `android/.gradle/`、`android/app/build/`、`*.jks`、`*.keystore` | 构建缓存与签名 |
| `releases/`、`*.zip`、`*.bundle` | 交付物不入库 |
| `.DS_Store`、`Thumbs.db`、`*.log` | 噪声 |

**实现保证**：快照统一用 `git archive <commit>` 生成，只可能包含已提交且被跟踪的文件；`.gitignore` 负责阻止误提交，脚本的密钥扫描作为第二道闸。

### 3.3 密钥扫描模式

`preflight.sh` 对 `git ls-files` 结果逐文件扫描，命中即中止：

```
eyJhbGciOi            # JWT
service_role
sbp_                  # Supabase token
ghp_ / github_pat_    # GitHub token
sk- / xoxb-           # 第三方 API key
-----BEGIN .* PRIVATE KEY-----
```

允许例外：`docs/**` 中的说明性占位（必须为 `***` 形式），需在 `preflight.sh` 中按路径白名单显式声明。

### 3.4 大文件与备份仓容量管理

| 阈值 | 规则 |
| --- | --- |
| 单文件 > 50MB | 告警，必须在任务报告中列出并说明用途 |
| 单文件 > 100MB | 禁止入库；GitHub 单文件硬限制，必须分片或压缩 |
| 备份仓 > 2GB | 容量告警，评估压缩/分片/清理无关产物 |
| 备份仓 > 5GB | 暂停新增快照，提交容量评审；未获用户同意不得继续 |
| 单任务快照 > 500MB | 告警，检查是否误带缓存、构建产物或未压缩语料 |

处理规则：

1. 语料、音频、图片等大资源按 ≤20MB 分片并压缩后入库，附 `ASSETS.sha256` 与来源说明。
2. `preflight.sh` 输出最大的 20 个文件及总容量；`snapshot.sh` 对超阈值文件直接告警。
3. 不得用 Git LFS 指针、submodule、gitlink、符号链接或外部下载链接替代快照中的实际文件。
4. 不得因为容量压力把完整快照改为差异备份；容量不足时由用户决定压缩、分片、扩容或调整保留策略。
5. 任何被排除的大文件都必须在任务报告中登记“未纳入原因 + 恢复方式”，不得静默丢失。

---

## 4. TAPIN-SAVE 布局

```
TAPIN-SAVE/
├── README.md                       # 备份仓说明、标签索引、恢复入口
├── .gitignore                      # 仅忽略系统噪声，不得忽略 W*/project、W*/tasks
├── W0/
│   ├── tasks/
│   │   ├── T0.1/
│   │   │   ├── project/            # 该任务完成时完整项目
│   │   │   ├── MANIFEST.sha256     # project/** 全量哈希（相对 T0.1/）
│   │   │   ├── FILELIST.txt
│   │   │   ├── SNAPSHOT.json
│   │   │   └── TASK-REPORT.md
│   │   ├── T0.2/ … T0.7/
│   ├── project/                    # 阶段结束时完整项目（阶段级归档）
│   ├── MANIFEST.sha256
│   ├── FILELIST.txt
│   ├── SNAPSHOT.json
│   ├── RELEASE.sha256
│   ├── TASK-INDEX.md               # 本阶段任务保存索引
│   ├── STAGE-REPORT.md
│   ├── TEST-REPORT.md
│   └── BACKUP-VERIFY.md
├── W1/ … W7/                       # 同上
└── W8/
```

规则：

1. **每个 `Wn/tasks/T<m>.<k>/project` 必须是该任务完成时的完整项目**，不是增量、不是补丁、不是子模块。
2. **每个 `Wn/project` 必须是该阶段结束时的完整项目**，不是任务快照的拼接或差异。
3. 不使用 git submodule / gitlink / 符号链接指向外部目录。
4. `Wn/tasks/T<m>.<k>/` 一经 `backup-w<n>-t<m>.<k>-verified` 标签固化，禁止修改、删除、重命名。
5. `Wn/` 一经 `backup-w<n>-verified` 标签固化，禁止修改、删除、重命名。
6. 同一阶段若需返工：只在**未验证**状态下修订；已验证后发现问题，新增 `Wn-r2/`、`Wn/tasks/T<m>.<k>-r2/` 及对应标签，并在报告中记录原因。
7. 备份仓不承载开发：除 `tools/backup/` 自动化写入外，人工改动必须在报告中登记。
8. 任务级快照必须可由 `MANIFEST.sha256` 单独恢复，不依赖阶段级目录或其他任务目录。

---

## 5. 标签与提交规范

| 项 | 规则 |
| --- | --- |
| 提交粒度 | 每任务一个快照提交；每阶段一个归档提交；提交信息含来源主仓 SHA |
| 标签生成 | 先推送提交，按 SHA 独立克隆验证；通过后才打 `verified` 标签并推送 |
| 任务标签 | `backup-w<n>-t<m>.<k>-verified`，每任务一个，不允许复用或改写 |
| 阶段标签 | `backup-w<n>-verified`，每阶段一个 |
| 不可变性 | 任一 `verified` 标签创建后禁止移动、覆盖、删除 |
| 禁止操作 | `git push --force`、`--force-with-lease`、`git tag -d`（对 verified）、`git rebase` 已推送历史 |
| 分支 | 备份仓仅使用 `main`，不建阶段分支，避免"同仓不同分支"式伪备份 |
| GitHub 保护 | 建议对 `backup-w*-verified` 配置 Ruleset：禁止删除、禁止非快进更新 |

> 不使用 `candidate` 标签：候选状态由“已推送但未打 verified 标签的提交”表达。验证失败时该提交保留但无标签，修正后以新任务号或 `-r2` 重做。

`SNAPSHOT.json` 字段：

```json
{
  "level": "task",
  "stage": "W0",
  "task": "T0.1",
  "sourceRepo": "https://github.com/BuSlemon/TAPIN",
  "sourceCommit": "<40 位 SHA>",
  "sourceBranch": "w0/baseline",
  "createdAt": "2026-12-01T00:00:00Z",
  "fileCount": 0,
  "totalBytes": 0,
  "manifestSha256": "<MANIFEST.sha256 的哈希>",
  "toolVersion": "backup-tools/1.0.0"
}
```

阶段级归档时 `level` 为 `stage`，`task` 字段省略。

---

## 6. 任务级与阶段级验收流程

### 6.1 任务级九步（每个任务固定）

| 步 | 动作 | 失败处理 |
| --- | --- | --- |
| 1 | 任务测试通过；`git status` 无遗漏；密钥扫描 0 命中 | 停止，修复后重跑 |
| 2 | 独立提交，信息含 `w<n>-t<m>`；推送 `origin` 开发分支 | 停止；不进入快照 |
| 3 | `preflight.sh --stage W<n> --task T<m>.<k>`：分支/远端/标签/密钥检查 | 修正后重跑 |
| 4 | `snapshot.sh` 导出 `W<n>/tasks/T<m>.<k>/project`，生成 `FILELIST` / `MANIFEST` / `SNAPSHOT.json` | 中止，清理未提交目录 |
| 5 | 备份仓提交并 `git push backup HEAD:main` | 中止；禁止强推；检查权限 |
| 6 | 按提交 SHA 在全新临时目录克隆 | 中止；检查仓库可达性 |
| 7 | `sha256sum -c` + 文件清单 diff + `npm ci && npm run verify` | 中止；定位差异；不打标签 |
| 8 | 验证通过后打 `backup-w<n>-t<m>.<k>-verified` 并推送 | 中止；保留无标签提交供排查 |
| 9 | 写 `TASK-REPORT.md` 与 `TASK-INDEX.md`，记录 SHA/标签/文件数/哈希/测试 | 未记录视为未完成 |

**任务门禁**：第 9 步未完成，不得开始下一个任务；保存失败时整个阶段暂停。

### 6.2 阶段级十步（每阶段结束固定）

| 步 | 动作 | 失败处理 |
| --- | --- | --- |
| 1 | 核对本阶段全部任务标签齐全、报告完整 | 停止，补齐任务级保存 |
| 2 | 主仓 `npm run verify` 通过，工作区干净，提交并推送；打 `w<n>-baseline` | 停止，不得进入归档 |
| 3 | `preflight.sh --stage W<n>` 检查 | 修正后重跑 |
| 4 | `snapshot.sh` 导出 `W<n>/project`，生成阶段清单与元数据 | 中止，清理未完成目录 |
| 5 | 备份仓提交并推送 `HEAD:main` | 中止；禁止强推 |
| 6 | 按提交 SHA 在全新临时目录克隆 | 中止；检查可达性 |
| 7 | 全量哈希与文件清单比对，执行完整构建与阶段测试 | 中止；修复后从第 1 步重来 |
| 8 | 打 `backup-w<n>-verified` 并推送；记录 `BACKUP-VERIFY.md` | 中止；保留无标签提交 |
| 9 | `package.sh` 生成 ZIP / Bundle / SHA256SUMS / 三份报告 | 中止；不得交付残缺包 |
| 10 | 独立解压 ZIP、复核清单与哈希、构建；提供下载；用户确认 | 不关闭阶段，不进入 W(n+1) |

**阶段门禁**：第 10 步未获用户确认，W(n+1) 不得开始；任务级保存不得跳过。

### 6.3 四维验证记录

每个任务与阶段的 `BACKUP-VERIFY.md` 必须分四节记录，缺一不得标记 `verified`：

| 维度 | 命令/证据 | 记录字段 |
| --- | --- | --- |
| 1. 文件清单与 SHA-256 | `sha256sum -c MANIFEST.sha256`、`diff FILELIST` | 文件数、失败文件、缺失/多余数 |
| 2. Git 提交、标签与远端历史 | `git ls-remote`、`git cat-file -t`、`git merge-base` | 提交 SHA、标签 SHA、远端 ref、祖先关系 |
| 3. 独立克隆恢复 | `git clone --branch <tag>` 到全新目录 | 克隆路径、标签、恢复文件数 |
| 4. 构建、类型检查与测试 | `npm ci && npm run verify` | 命令、退出码、测试通过数、构建产物 |

任何一项失败：不得创建 `verified` 标签；已存在的失败记录保留，修复后重新生成快照，不复用失败产物。

---

## 7. 关键命令集

### 7.1 生成任务快照

```bash
STAGE=W0
TASK=T0.2
SRC=/workspace
SAVE=/workspace/../TAPIN-SAVE
COMMIT=$(git -C "$SRC" rev-parse HEAD)
DEST="$SAVE/$STAGE/tasks/$TASK"
mkdir -p "$DEST/project"
git -C "$SRC" archive --format=tar "$COMMIT" | tar -xf - -C "$DEST/project"
(
  cd "$DEST"
  find project -type f -print0 | sort -z | xargs -0 sha256sum > MANIFEST.sha256
  find project -type f | sort > FILELIST.txt
)
```

### 7.2 生成阶段快照

```bash
STAGE=W0
COMMIT=$(git -C "$SRC" rev-parse HEAD)
DEST="$SAVE/$STAGE"
mkdir -p "$DEST/project"
git -C "$SRC" archive --format=tar "$COMMIT" | tar -xf - -C "$DEST/project"
(
  cd "$DEST"
  find project -type f -print0 | sort -z | xargs -0 sha256sum > MANIFEST.sha256
  find project -type f | sort > FILELIST.txt
)
```

### 7.3 独立校验

```bash
# 任务级：按已验证标签克隆
rm -rf /tmp/verify-task
git clone --depth 1 --branch backup-w0-t0.2-verified \
  https://github.com/BuSlemon/TAPIN-SAVE.git /tmp/verify-task
cd /tmp/verify-task/W0/tasks/T0.2
sha256sum -c MANIFEST.sha256
diff <(sort FILELIST.txt) <(find project -type f | sort)
```

尚未打标签时，按提交 SHA 克隆同一个提交进行验证：

```bash
git clone https://github.com/BuSlemon/TAPIN-SAVE.git /tmp/verify-sha
git -C /tmp/verify-sha checkout <COMMIT>
```

### 7.4 恢复与构建

```bash
# 仅恢复任务文件
rsync -a /tmp/verify-task/W0/tasks/T0.2/project/ /workspace-restored/

# 或从 Bundle 恢复完整历史
git bundle verify /path/TAPIN-W0.bundle
git clone /path/TAPIN-W0.bundle TAPIN-restored
cd TAPIN-restored && npm ci && npm run verify
```

### 7.5 推送（禁止强推）

```bash
cd "$SAVE"

# 任务级
git add "$STAGE/tasks/$TASK"
git commit -m "backup(w0-t0.2): full snapshot @ $(echo "$COMMIT" | cut -c1-7)"
git push backup HEAD:main

# 验证通过后再打标签
git tag -a "backup-w0-t0.2-verified" -m "W0 T0.2 verified"
git push backup "backup-w0-t0.2-verified"

# 阶段级（全部任务完成后）
git add "$STAGE/project"
git commit -m "backup(w0): full stage snapshot @ $(echo "$COMMIT" | cut -c1-7)"
git push backup HEAD:main
git tag -a "backup-w0-verified" -m "W0 stage verified"
git push backup "backup-w0-verified"
```

任何命令返回 non-fast-forward，都必须停止并排查，**不得**改用 `--force`。

---

## 8. 完整下载交付布局

每阶段在 `/workspace/releases/W<n>/` 生成，并提供下载链接：

```
releases/W0/
├── TAPIN-W0-full.zip          # 顶层目录 TAPIN-W0/，即完整项目
├── TAPIN-W0.bundle            # git bundle --all，含完整历史
├── SHA256SUMS.txt             # 对 zip / bundle 的哈希
├── MANIFEST.sha256            # 与备份仓 W0/ 一致
├── FILELIST.txt
├── W0-STAGE-REPORT.md
├── W0-TEST-REPORT.md
├── W0-BACKUP-VERIFY.md
└── W0-TASK-INDEX.md           # 本阶段任务保存点索引
```

任务级快照不额外打包 ZIP，但必须保留在备份仓 `W0/tasks/T0.<k>/` 中，保证任一任务可独立恢复；阶段下载包以阶段归档为准。

ZIP 规则：
- 顶层唯一目录 `TAPIN-W0/`，解压即项目根，不含 `project/` 中间层。
- 不包含 `node_modules`、`dist`、`.env`、`releases`。
- 必须包含 `package-lock.json` 与全部文档、脚本。
- 生成后必须：独立解压 → 文件数比对 `FILELIST` → `sha256sum -c` 抽查 → `npm ci` → `npm run verify`。

Bundle 规则：
- `git bundle create TAPIN-W<n>.bundle --all`，包含该阶段全部分支与标签。
- `git bundle verify` 必须通过。
- Bundle 用于历史恢复，ZIP 用于直接使用，两者互补。

报告内容最低要求：

| 报告 | 必含内容 |
| --- | --- |
| `W<n>-STAGE-REPORT.md` | 目标、范围、交付物、变更、已知限制、下一步、来源提交 |
| `W<n>-TEST-REPORT.md` | 执行命令、通过/失败项、覆盖率或测试计数、未覆盖项与理由 |
| `W<n>-BACKUP-VERIFY.md` | 克隆命令、文件数、哈希比对结果、构建结果、时间戳、执行者 |

---

## 9. 沙盒重置与异常中断恢复

沙盒可能随时被重置，禁止从空白目录直接重建。恢复顺序固定：

1. 检查当前工作区与 Git 状态（是否还有可提交内容）。
2. 检查 `origin` 与 `backup` 远端配置及可达性。
3. 获取远端最新提交与全部 `verified` 标签，按时间排序。
4. 找到最近一次成功的**任务级**快照（优先）或阶段级归档。
5. 独立克隆该标签，校验 `MANIFEST.sha256`、`FILELIST.txt` 与 `SNAPSHOT.json`。
6. 恢复 `project/` 到工作目录，重建 `.env.local`（按 `.env.example`，密钥另行获取）。
7. 执行 `npm ci`、类型检查、构建与测试。
8. 对照最近一份 `TASK-REPORT.md`，确认哪些工作已保存、哪些可能丢失。
9. 向用户报告恢复点、最后成功提交 SHA、可能丢失的范围与建议。
10. 恢复验证通过并经用户确认后，才允许继续开发。

**禁止**：把沙盒当前状态当作唯一数据源；未推送的本地提交不视为已备份；未经远端检查直接新建项目。

---

## 10. 权限隔离与安全

| 项 | 规则 |
| --- | --- |
| 远端隔离 | `origin` 与 `backup` 为两个独立仓库，互不替代 |
| 凭据 | 仅通过 Git credential helper / 环境变量注入，不写入仓库文件、不写入脚本、不写入文档 |
| 备份仓可见性 | 含全量源码，必须为 private；**首次上传任何源码前必须由用户改为 private 并确认**，未确认不得推送 |
| 生产数据 | 旧 Supabase 项目 `cafe` 含真实用户数据，禁止连接、禁止导出到备份 |
| 密钥轮换 | 一旦发现历史泄露，先轮换再继续，报告中登记 |
| 最小权限 | 备份写入仅使用可推送该仓库的凭据；不使用 admin 级 token 做日常操作 |

---

## 11. 失败与回滚

| 场景 | 处理 |
| --- | --- |
| `origin` 推送失败 | 立即停止后续任务；保留工作区；不得只报告本地提交成功 |
| `backup` 推送失败 | 立即停止；检查认证/权限；禁止强推 |
| GitHub 认证异常 | 停止；重新认证；记录最后成功保存点 |
| 独立克隆失败 | 停止；检查仓库可达性与提交是否存在 |
| 文件清单不一致 | 停止；定位差异文件；不打 `verified` 标签 |
| SHA-256 校验失败 | 停止；重新生成快照；旧快照保留不删 |
| 发现真实密钥/敏感数据 | 停止；移除并轮换；报告中登记，不得静默删除 |
| 快照无法独立恢复 | 停止；视为保存失败；不得进入下一任务 |
| 任务快照生成中断 | 删除未提交的 `Wn/tasks/T<m>.<k>/`，重跑；不得部分提交 |
| 阶段归档生成中断 | 删除未提交的 `Wn/project/` 与阶段清单，重跑 |
| 推送被拒（non-fast-forward） | 停止；比对远端历史；禁止强推；必要时新建 `Wn-r2` |
| 构建失败 | 阶段不通过；修复后重新生成快照，不复用失败产物 |
| 已验证快照损坏 | 不修改；新增 `Wn-r2` + `verified-r2`，在报告中说明 |
| 用户未确认下载 | 阶段保持打开；不推进下一阶段 |

失败时必须输出：失败原因、最后一个成功保存点（阶段/任务/标签/提交 SHA）、已推送与未推送内容、恢复方法与待用户处理事项。**只有远端推送成功且独立克隆验证通过，才能称为“远端已验证保存”。**

---

## 12. 制度红线

1. 不得用同一仓库的不同分支充当"独立备份"。
2. 不得用 submodule / gitlink / 符号链接充当快照。
3. 不得只备份差异文件，不得只保存 commit 或 diff。
4. 不得对已推送历史强推、改写、删除。
5. 不得移动或删除任何 `backup-w*-verified` 或 `backup-w*-t*-verified` 标签。
6. 不得把 Token、Secret、私钥写入任何项目文件或备份目录。
7. 不得在用户确认下载前声称阶段完成。
8. 不得把旧项目测试报告作为新项目验收依据。
9. 不得跳过任务级保存直接做阶段归档。
10. 不得把“本地已提交”描述为“远端备份成功”。
11. 不得在 `TAPIN-SAVE` 为 public 且用户未确认时上传任何源码。
12. 不得为制造保存点而修改无意义的代码。

---

## 13. 文档交叉检查与冲突关闭

### 13.1 v0.3 已裁定并关闭

| 编号 | 原冲突 | 裁定 | 已同步文档 |
| --- | --- | --- | --- |
| C1 | Monorepo（`apps/web` + `packages/*`）vs 单包 `src/` | **单包**：根目录 `package.json` 管理 React + Vite + TS，不使用 npm workspaces | 02、03、04、05 |
| C2 | 390px vs 320/768/1440 | **统一四档**：320 / 390 / 768 / 1440 | 03、04、05 |
| C3 | `tsconfig.base.json` / `prettier.config.cjs` vs 根配置 | **统一根目录** `tsconfig.json`、`.prettierrc.json`，删除冲突要求 | 03、04、05 |

### 13.2 v0.3 检查中发现并关闭的其他一致性问题

| 编号 | 问题 | 处理 | 涉及文档 |
| --- | --- | --- | --- |
| C4 | 路由目录不一致：`src/app/router.tsx` vs `src/router/index.tsx` | 统一为 `src/router/`（路由表与守卫），`src/app/` 只放 Provider、启动引导与错误边界 | 02、04、05 |
| C5 | 02 中残留 `packages/ui` 作为 Token 来源 | 改为 `src/styles` 提供 `tokens.css`、`src/motion` 提供 Token 镜像 | 02 |
| C6 | 05 目标目录树缺少 `src/pages/`，与 02 分层不一致 | 目录树补入 `src/pages/`（W2） | 05 |
| C7 | 任务目录占位混用 `T<m>` 与 `T<m>.<k>` | 统一为 `T<m>.<k>` | 05 |

以上均为文档一致性修正，未改动任何已确认的产品需求。

### 13.3 当前检查结果

- 五份文档已统一为单包结构与四档断点。
- 前端先行顺序已写入 01 页面阶段列、02 原则 8、03 全阶段、04 W0 门禁、05 结构注释。
- C1–C7 均已关闭；未发现未登记的目录、配置、验收标准或阶段依赖冲突。
- 若后续发现冲突，登记在此表并报告用户，不擅自修改已确认产品需求。

### 13.4 已对齐项

备份脚本统一为 `tools/backup/`；阶段交付包统一为 `TAPIN-W<n>-full.zip`；验证报告统一为 `W<n>-BACKUP-VERIFY.md`；标签体系统一为任务级 + 阶段级 `verified`，不使用 `candidate`；W2/W3 仅 Mock，W5 后端依据 W4 契约，W6 才联调。

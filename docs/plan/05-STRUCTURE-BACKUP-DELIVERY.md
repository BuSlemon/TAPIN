# TAPIN 项目结构、阶段备份与完整下载交付制度

> 适用范围：W0–W8 全部阶段
> 关联：[03-ROADMAP.md](./03-ROADMAP.md)、[04-W0-EXECUTION.md](./04-W0-EXECUTION.md)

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
├── public/
│   ├── manifest.webmanifest
│   └── icons/                      # W1
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── router/                     # 路由表与守卫
│   ├── app/                        # providers、启动引导、错误边界
│   ├── features/
│   │   ├── auth/                   # W2
│   │   ├── home/                   # W2
│   │   ├── plan/                   # W3
│   │   ├── study/                  # W3
│   │   ├── stats/                  # W3
│   │   ├── dictionary/             # W4
│   │   ├── notes/                  # W4
│   │   ├── custom-words/           # W4
│   │   ├── ai-chat/                # W6
│   │   ├── rooms/                  # W6
│   │   ├── notifications/          # W7
│   │   └── settings/               # W2
│   ├── domain/                     # 纯领域模型与规则（无 React、无 IO）
│   ├── data/
│   │   ├── db/                     # Dexie schema（W3/W5）
│   │   ├── repositories/           # 本地仓储
│   │   ├── sync/                   # outbox、拉取、冲突
│   │   └── remote/                 # supabase 客户端
│   ├── ai/                         # 提示词、安全过滤、调用封装（W6）
│   ├── platform/                   # web / android 适配层
│   ├── components/                 # 跨模块通用组件
│   ├── styles/                     # tokens.css、global.css
│   ├── motion/                     # tokens、presets
│   ├── lib/                        # env、logger、时间、id
│   └── test/                       # 测试工具与冒烟
├── supabase/
│   ├── config.toml
│   ├── migrations/
│   └── functions/
│       ├── ai-chat/
│       ├── chat-ai-config/
│       ├── room-ai-worker/
│       └── push-tick/
├── android/                        # W7 Capacitor 工程
├── docs/
│   ├── plan/                       # 01–05 + FREEZE.md
│   ├── adr/
│   ├── product/
│   ├── design/
│   ├── backend/
│   ├── ops/
│   └── stages/                     # Wn 阶段报告归档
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
| 阶段标签（备份仓） | `backup-w<n>-verified` | `backup-w5-verified` |
| 候选标签（备份仓） | `backup-w<n>-candidate` | `backup-w5-candidate` |
| 阶段标签（主仓） | `w<n>-baseline` | `w5-baseline` |
| 阶段分支 | `w<n>/<scope>` | `w5/sync-engine` |
| 备份提交 | `backup(w<n>): full snapshot @ <sha7>` | `backup(w5): full snapshot @ a1b2c3d` |
| 迁移文件 | `YYYYMMDDHHMMSS_slug.sql` | `20260301120000_init_domain.sql` |
| Edge Function | kebab-case | `room-ai-worker` |
| React 组件 | PascalCase 文件 | `StudyCard.tsx` |
| 非组件模块 | kebab-case | `sync-engine.ts` |
| 交付包 | `TAPIN-W<n>-full.zip`、`TAPIN-W<n>.bundle` | — |
| 报告 | `W<n>-STAGE-REPORT.md` 等 | — |

---

## 3. 快照包含与排除

### 3.1 必须包含

- 全部被 Git 跟踪的源码、配置、文档、脚本。
- `package-lock.json`（保证可复现安装）。
- `supabase/migrations/**`、`supabase/functions/**`。
- `.env.example`（仅键名）。
- 阶段报告与测试报告（放在 `Wn/` 根，不放进 `project/`）。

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

---

## 4. TAPIN-SAVE 布局

```
TAPIN-SAVE/
├── README.md                       # 备份仓说明、标签索引、恢复入口
├── .gitignore                      # 仅忽略系统噪声，不得忽略 W*/project
├── W0/
│   ├── project/                    # 该阶段结束时完整项目
│   ├── MANIFEST.sha256             # project/** 全量哈希（相对 W0/）
│   ├── FILELIST.txt                # project/** 全量路径（相对 W0/）
│   ├── SNAPSHOT.json               # 来源提交、时间、文件数、清单哈希
│   ├── RELEASE.sha256              # 对应 ZIP/Bundle 的哈希
│   ├── STAGE-REPORT.md
│   ├── TEST-REPORT.md
│   └── BACKUP-VERIFY.md
├── W1/ … W7/                       # 同上
└── W8/
```

规则：

1. **每个 `Wn/project` 必须是该阶段结束时的完整项目**，不是增量、不是补丁、不是子模块。
2. 不使用 git submodule / gitlink / 符号链接指向外部目录。
3. `Wn/` 一经 `backup-w<n>-verified` 标签固化，禁止修改、删除、重命名。
4. 同一阶段若需返工：只在**未验证**状态下修订；已验证后发现问题，新增 `Wn-r2/` 与 `backup-w<n>-verified-r2`，并在 `STAGE-REPORT.md` 记录原因。
5. 备份仓不承载开发：除 `tools/backup/` 自动化写入外，人工改动必须在报告中登记。

---

## 5. 标签与提交规范

| 项 | 规则 |
| --- | --- |
| 提交粒度 | 每阶段一个快照提交，提交信息含来源主仓 SHA |
| 候选标签 | 推送后立即打 `backup-w<n>-candidate`，用于独立克隆验证 |
| 验证标签 | 验证通过后在同一提交打 `backup-w<n>-verified` 并推送 |
| 不可变性 | `verified` 标签创建后禁止移动、覆盖、删除 |
| 禁止操作 | `git push --force`、`--force-with-lease`、`git tag -d`（对 verified）、`git rebase` 已推送历史 |
| 分支 | 备份仓仅使用 `main`，不建阶段分支，避免"同仓不同分支"式伪备份 |
| GitHub 保护 | 建议对 `backup-w*-verified` 配置 Ruleset：禁止删除、禁止非快进更新 |

`SNAPSHOT.json` 字段：

```json
{
  "stage": "W0",
  "sourceRepo": "https://github.com/BuSlemon/TAPIN",
  "sourceCommit": "<40 位 SHA>",
  "sourceBranch": "main",
  "createdAt": "2026-12-01T00:00:00Z",
  "fileCount": 0,
  "totalBytes": 0,
  "manifestSha256": "<MANIFEST.sha256 的哈希>",
  "toolVersion": "backup-tools/1.0.0"
}
```

---

## 6. 十步验收流程（每阶段固定）

| 步 | 动作 | 失败处理 |
| --- | --- | --- |
| 1 | 主仓 `npm run verify` 通过，工作区干净，提交并推送；打 `w<n>-baseline` | 停止，不得进入快照 |
| 2 | `preflight.sh --stage W<n>`：分支/远端/密钥/忽略项检查 | 修正后重跑 |
| 3 | `snapshot.sh`：`git archive` 导出 `project/`，生成 `FILELIST` / `MANIFEST` / `SNAPSHOT.json` | 中止，清理未完成目录 |
| 4 | 备份仓提交 + `candidate` 标签 + `git push backup HEAD:main` + 推送标签 | 中止，禁止强推；检查权限 |
| 5 | 在全新临时目录 `git clone --branch backup-w<n>-candidate` | 中止，检查仓库可达性 |
| 6 | `sha256sum -c MANIFEST.sha256`，并 `diff` 文件清单 | 中止；定位差异文件 |
| 7 | 在克隆副本中 `npm ci && npm run verify`（按阶段测试矩阵） | 中止；修复后从第 1 步重来 |
| 8 | 打 `backup-w<n>-verified` 并推送；记录 `BACKUP-VERIFY.md` | 中止；保留 candidate 供排查 |
| 9 | `package.sh` 生成 ZIP / Bundle / SHA256SUMS / 三份报告 | 中止；不得交付残缺包 |
| 10 | 独立解压 ZIP、复核清单与哈希、执行基础构建；提供下载；用户确认 | 不关闭阶段，不进入 W(n+1) |

**阶段门禁**：第 10 步未获用户确认，W(n+1) 不得开始。

---

## 7. 关键命令集

### 7.1 生成快照

```bash
STAGE=W0
SRC=/workspace
SAVE=/workspace/../TAPIN-SAVE
COMMIT=$(git -C "$SRC" rev-parse HEAD)
mkdir -p "$SAVE/$STAGE/project"
git -C "$SRC" archive --format=tar "$COMMIT" | tar -xf - -C "$SAVE/$STAGE/project"
(
  cd "$SAVE/$STAGE"
  find project -type f -print0 | sort -z | xargs -0 sha256sum > MANIFEST.sha256
  find project -type f | sort > FILELIST.txt
  sha256sum MANIFEST.sha256 > .manifest.sha
)
```

### 7.2 独立校验

```bash
rm -rf /tmp/verify-$STAGE
git clone --depth 1 --branch backup-w0-verified \
  https://github.com/BuSlemon/TAPIN-SAVE.git /tmp/verify-$STAGE
cd /tmp/verify-$STAGE/$STAGE
sha256sum -c MANIFEST.sha256
diff <(sort FILELIST.txt) <(find project -type f | sort)
diff <(sha256sum MANIFEST.sha256) .manifest.sha
```

注：`.manifest.sha` 仅作为本地生成时的自校验，不入库亦可；正式校验以 `SNAPSHOT.json.manifestSha256` 为准。

### 7.3 恢复与构建

```bash
# 仅恢复项目文件
rsync -a /tmp/verify-W0/W0/project/ /workspace-restored/

# 或从 Bundle 恢复完整历史
git bundle verify /path/TAPIN-W0.bundle
git clone /path/TAPIN-W0.bundle TAPIN-restored
cd TAPIN-restored && npm ci && npm run verify
```

### 7.4 推送（禁止强推）

```bash
cd "$SAVE"
git add "$STAGE"
git commit -m "backup(w0): full snapshot @ $(echo "$COMMIT" | cut -c1-7)"
git tag -a "backup-w0-candidate" -m "W0 candidate"
git push backup HEAD:main
git push backup "backup-w0-candidate"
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
└── W0-BACKUP-VERIFY.md
```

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

## 9. 沙盒重置恢复

沙盒可能随时被重置，恢复顺序固定：

1. `git clone --branch backup-w<n>-verified https://github.com/BuSlemon/TAPIN-SAVE.git`
2. 校验 `MANIFEST.sha256` 与 `FILELIST.txt`。
3. 将 `W<n>/project/` 复制到工作目录，或从 `TAPIN-W<n>.bundle` 克隆完整历史。
4. `npm ci` → `npm run verify`。
5. 确认 `origin` 与 `backup` 两个远端均正确后继续开发。

**禁止**：把沙盒当前状态当作唯一数据源；未推送的本地提交不视为已备份。

---

## 10. 权限隔离与安全

| 项 | 规则 |
| --- | --- |
| 远端隔离 | `origin` 与 `backup` 为两个独立仓库，互不替代 |
| 凭据 | 仅通过 Git credential helper / 环境变量注入，不写入仓库文件、不写入脚本、不写入文档 |
| 备份仓可见性 | 含全量源码，应为 private；public 状态需用户明确接受 |
| 生产数据 | 旧 Supabase 项目 `cafe` 含真实用户数据，禁止连接、禁止导出到备份 |
| 密钥轮换 | 一旦发现历史泄露，先轮换再继续，报告中登记 |
| 最小权限 | 备份写入仅使用可推送该仓库的凭据；不使用 admin 级 token 做日常操作 |

---

## 11. 失败与回滚

| 场景 | 处理 |
| --- | --- |
| 快照生成中断 | 删除未提交的 `Wn/` 目录，重跑；不得部分提交 |
| 推送被拒（non-fast-forward） | 停止；比对远端历史；禁止强推；必要时新建 `Wn-r2` |
| 哈希不一致 | 定位差异文件；若为工具缺陷，修复工具并从第 1 步重来 |
| 构建失败 | 阶段不通过；修复后重新生成快照，不使用旧 candidate |
| 已验证快照损坏 | 不修改；新增 `Wn-r2` + `verified-r2`，在报告中说明 |
| 用户未确认下载 | 阶段保持打开；不推进下一阶段 |

---

## 12. 制度红线

1. 不得用同一仓库的不同分支充当"独立备份"。
2. 不得用 submodule / gitlink / 符号链接充当快照。
3. 不得只备份差异文件。
4. 不得对已推送历史强推、改写、删除。
5. 不得移动或删除 `backup-w*-verified` 标签。
6. 不得把 Token、Secret、私钥写入任何项目文件或备份目录。
7. 不得在用户确认下载前声称阶段完成。
8. 不得把旧项目测试报告作为新项目验收依据。

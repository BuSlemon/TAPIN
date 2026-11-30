# TAPIN｜第一阶段项目启动与环境核验报告

- 报告时间：2026-11-30 15:34（Asia/Shanghai）
- 执行范围：只读核验与资料整理
- 执行边界：未部署、未修改生产数据库、未生成或替换任何密钥、未改动环境变量、未提交 Git、未新增产品功能
- 结论摘要：沙盒、终端、文件读写、Git 拉取、Supabase 与既有生产站点均可用；**GitHub 仓库内没有源码与产品文档，代码基线为空**。后端与线上产物包含较完整的 TAPIN 实现，可作为重建基线的证据，但不能替代正式 PRD 与验收标准。

---

## 1. 环境可用性

| 检查项 | 结果 | 证据 |
| --- | --- | --- |
| 云端沙盒 | 在线 | 主机 `all-in-one-98-xtt2g`，Linux x86_64，区域 CN，沙盒名 `run-harness-6b0d2638...` |
| Shell / 命令执行 | 正常 | 多组命令均正常返回，退出码 0 |
| 文件读写 | 正常 | 工作区可写；本报告已写入 `/workspace/docs/`；临时文件仅写入 `/tmp` |
| 工作目录 | `/workspace` | 仅含 `.git` 与 `README.md` |
| Node.js | v24.1.0 | `node -v` |
| npm / pnpm | 11.4.2 / 10.5.2 | `npm -v` / `pnpm -v` |
| Git | 2.43.0 | `git --version` |
| Python | 3.14.8 | `python3 --version` |
| GitHub CLI | 2.45.0（未登录） | `gh auth status` 返回未登录 |
| npm Registry | 可达 | `npm ping` PONG |
| 磁盘 | 充足 | `/workspace` 1.5T，已用 6% |
| 前端部署能力 | 就绪（本阶段未使用） | 部署插件 `deployment/0.0.43` 已安装，`/data/user/deployment.sock` 存在，且已有线上生产站点 |
| 现有生产站点 | HTTP 200 | `https://37mgsd3u5ed8lucwl1a.traesite.cn`，静态资源 `Cache-Control: no-store`，构建时间 2026-11-29 23:38 UTC |

说明：沙盒环境变量中已注入标准代理（`HTTP_PROXY`/`HTTPS_PROXY`/`NO_PROXY`），GitHub 与 Supabase 的 HTTPS 访问均通过该出口成功。

---

## 2. GitHub 状态

| 项 | 状态 |
| --- | --- |
| 远端仓库 | `https://github.com/BuSlemon/TAPIN` |
| 当前分支 | `trae/agent-zVE0zp`（无 upstream） |
| 远端分支 | `origin/main` 存在；`origin/HEAD -> origin/main` |
| 最新提交 | `070541f first commit`（main 与当前分支同一提交） |
| 仓库文件 | 仅 `README.md`（11 字节，内容：`"# TAPIN"`） |
| 工作区状态 | 干净，与 `origin/main` 差异 0 |
| 连接能力 | `git fetch --dry-run` 成功，平台凭据位于 `credential.helper=store --file=/run/shared/git/credentials` |
| GitHub API / gh | 未认证；REST API 返回 403（未认证限流），`gh` 未登录 |

**结论**：Git 通道可用、可拉取；但**仓库没有前端源码、Supabase 迁移、Edge Functions 源码、设计稿或产品文档**，无法从 GitHub 恢复任何工程基线。推送能力依赖平台注入的凭据，尚未做实际推送验证（本阶段不提交）。

---

## 3. 后端配置状态

### 3.1 环境变量（仅列名称，不输出值）

沙盒进程环境中与后端相关的变量：

- `SUPABASE_ACCESS_TOKEN`
- `SUPABASE_DB_PASSWORD`
- `SUPABASE_PROJECT_ID`
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`（新版 `sb_publishable_*` 公钥，供前端使用）

其他相关变量名：`TRAE_REMOTE_SANDBOX_NAME`、`TRAE_REMOTE_REGION`、`TRAE_PROJECT_ID`、`PREVIEW_PROXY_PUBLIC_PORT`、`OPEN_PREVIEW_CDP_ENDPOINT`。

- 工作区**不存在** `.env` / `.env.local` / `.env.example`；配置来源为沙盒进程环境注入，而非仓库文件。
- 未发现 `service_role` 等私钥暴露在前端或工作区。
- 前端仅持有 URL 与 publishable key，符合“密钥不下前端”的既有规则。

### 3.2 Supabase 项目

| 项 | 值 |
| --- | --- |
| 项目名 | `cafe` |
| Project Ref | `dkbomfnzpqtilfjztwpa` |
| 状态 | `ACTIVE_HEALTHY` |
| 区域 | `ap-south-1`（印度） |
| 创建时间 | 2026-11-27 |
| 数据库 | PostgreSQL 17.12，约 17 MB |
| Auth | 邮箱登录开启；匿名/游客登录开启；邮箱确认关闭；JWT 有效期 3600s |
| Site URL | `https://37mgsd3u5ed8lucwl1a.traesite.cn` |
| 允许回调 | 生产域名、`http://localhost:5174` 及其子路径 |
| Storage | 0 个 bucket |
| Realtime 发布表 | `rooms`、`room_members`、`room_messages` |

迁移记录（8 条）：

```
20261128131000  initial_schema
20261128131100  rls_policies
20261128131200  sync_and_room_functions
20261129160000  chat_01_schema
20261129160100  chat_02_rls
20261129160200  chat_03_rpc
20261129160300  chat_04_search
20261129160400  chat_05_realtime
```

数据库对象（public 25 张表 + 1 个视图，另有 auth/cron 等系统表）：

| 域 | 表 |
| --- | --- |
| 账号与档案 | `profiles`、`user_devices` |
| 学习 | `study_queue`、`study_sessions`、`session_settlements`、`learning_events`、`user_progress`、`user_state`、`custom_words` |
| 内容 | `notes`、`note_links` |
| 同步 | `sync_changes`、`sync_conflicts` |
| 通知 | `notification_preferences`、`push_subscriptions`、`push_outbox`、`push_deliveries` |
| 聊天室 | `rooms`、`room_members`、`room_messages`、`room_topics`、`room_memory`、`room_context_snapshots` |
| 聊天室 AI | `room_ai_configs`、`room_ai_runs`、`room_ai_secrets` |

数据规则证据：业务表普遍采用 `user_id / id / lang / payload(jsonb) / deleted / client_updated_at / server_updated_at / version / server_seq` 结构；`sync_changes` 作为变更流，`sync_conflicts` 记录冲突；22 张 public 表已配置 RLS 策略（共 55 条）。

### 3.3 Edge Functions

| 函数 | 版本 | 状态 | verify_jwt |
| --- | --- | --- | --- |
| `ai-chat` | v10 | ACTIVE | false |
| `chat-ai-config` | v8 | ACTIVE | false |
| `room-ai-worker` | v6 | ACTIVE | false |
| `push-tick` | v9 | ACTIVE | false |

### 3.4 定时任务与密钥托管

- `pg_cron` 任务 2 个，均为每分钟执行：`tapin-push-tick`、`tapin-room-ai-tick`。
- 扩展：`pg_cron`、`pg_net`、`pg_stat_statements`、`pg_trgm`、`pgcrypto`、`plpgsql`、`supabase_vault`、`uuid-ossp`。
- Edge Function 密钥名称：`VAPID_SUBJECT`、`VAPID_PUBLIC_KEY`、`VAPID_PRIVATE_KEY`、`PUSH_TICK_SECRET`、`ROOM_AI_TICK_SECRET`、`SUPABASE_URL`、`SUPABASE_ANON_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、`SUPABASE_PUBLISHABLE_KEYS`、`SUPABASE_SECRET_KEYS`、`SUPABASE_JWKS`、`SUPABASE_DB_URL`。
- 房间 AI 的第三方 Key 采用 Vault 托管（`room_ai_secrets.vault_secret_id`），数据库内不存明文。

### 3.5 现有生产数据规模（只读统计）

`auth.users` 6、`profiles` 6、`learning_events` 8、`notes` 1、`rooms` 0、`room_messages` 0、`push_outbox` 0、`custom_words` 0。

**结论**：已有真实用户数据，生产库不可作为开发/测试库使用。

### 3.6 认证、数据与 API 接入方式

- 前端使用 `supabase-js`（`createClient`、`auth`、`functions.invoke`、Realtime）。
- 认证：邮箱账号 + 匿名（游客）账号；游客可本地使用，登录后跨设备同步。
- 数据：本地优先（IndexedDB），云端通过业务表 + `sync_changes` 增量同步，冲突入 `sync_conflicts`。
- AI：前端通过**同源 `/api/` 代理**访问模型；房间 AI 由 Edge Function 调度，Key 存 Vault。
- 通知：Web Push（VAPID）+ Service Worker + 服务端 `push_outbox`/`push_deliveries` + 每分钟 `push-tick`。

### 3.7 线上产物核查（只读）

- PWA：`manifest.webmanifest`（standalone、portrait、启动图与图标齐备）、`sw.js`（Web Push + 辞书语料缓存）。
- 设计 Token：`/css/tapin-tokens.css`，标注 “TAPIN DESIGN TOKENS v5 — 新 Sketch 黄色体系 · 桌面 1920×1080”，基准为 `TAPIN UI.sketch（2026-11）`。
- 前端构建：单页应用，`/assets/index-DiGq2FCj.js` 约 1.56 MB，React 18.3.1 + Vite 构建。
- 辞书语料：`/legacy/data/` 下 `corpus-ja.js` 7.46 MB、`corpus-index.js` 5.51 MB、`corpus-en.js` 4.35 MB、`sent-zh.js` 1.97 MB，合计约 19 MB；另有 `dictionaries.js`、`words-ja.js`、`words-en.js`、`dict-modern.js`、`grammar-ja.js` 等语料文件。
- 路由（从构建产物提取）：`/home`、`/overview`、`/study`、`/review`、`/plan`、`/dictionary`、`/dictionary/web`、`/notes`、`/custom`、`/community`、`/messages`、`/ai`、`/stats`、`/profile`、`/settings`、`/notifications`、`/hidden`、`/iceberg`、`/legacy`，以及 `/auth/link`、`/auth/recovery`、`/auth/reset`。
- 线上 `/api/*` 端点（`/api/ai/status`、`/api/auth/guest`、`/api/knowledge`、`/api/broadcast`、`/api/web`）当前均返回 **404**，即同源 AI/账号代理未随静态站部署。

---

## 4. 产品规划资料完整度

> 说明：仓库内无任何产品文档。以下“已核实”均来自线上前端产物、Supabase 结构与函数配置的只读证据；**不得视为正式需求文档或验收标准**。

| 需求分类 | 完整度 | 已核实的实现证据 | 待补充 |
| --- | --- | --- | --- |
| 产品定位与目标用户 | 部分 | 线上文案 “TAPIN · 微学习”“本地优先 · 通知微学习”“通知栏快速刷题”；以通知为入口、碎片时间学习 | 正式定位陈述、目标用户画像、核心场景优先级、成功指标 |
| 功能模块及完整需求 | 部分 | 19 条前端路由覆盖首页/概览/学习/复习/计划/辞书/笔记/自定义词/社区/消息/AI/统计/设置/通知等 | 每个模块的完整需求、边界、权限、异常流程 |
| 学习引擎与辞书 | 部分（较强） | 词书、等级、学习计划（每日新词/复习量/学习日）、按掌握度的复习间隔、评级（含 SSS+）、连击、正确率、错题/错词复习、隐藏词；本地辞书引擎 `WF.Dict`；日语 JLPT N1–N5、英语、中文释义/例句；TTS | 间隔算法参数、评级阈值、每日上限规则、词书清单与来源、语料版权授权 |
| AI 与聊天室 | 部分（较强） | 8 位房间码、成员角色、话题/摘要/记忆/上下文快照、AI 触发模式、Realtime、聊天搜索、导入导出；4 个 Edge Functions；房间 AI Key 存 Vault | AI Provider 清单与默认模型、Prompt 规范、额度/成本策略、代理部署方案 |
| 通知系统 | 部分（较强） | Web Push + VAPID、Service Worker、每日打卡/每周汇总、勿扰时段、连续忽略降频/暂停、通知栏答题、`push_outbox`/`push_deliveries`、每分钟调度 | 通知运营策略、文案规范、频控指标、各平台差异的验收口径 |
| Web 与 Android 平台 | Web 已核实 / Android 缺失 | Web：PWA 已上线；Android：仅见 WebView 桥接文案（系统通知、日程闹钟、Android TTS） | Android 工程与打包/签名/发布渠道、原生桥接口协议、APK 产物 |
| UI 设计规范 | 部分（较强） | `tapin-tokens.css v5` 完整语义 Token：品牌黄 `#ffeb3b`/`#ffe600`、纸面 `#f5f5f5`、字阶、4px 间距、0–5px 圆角、阴影、动效、深浅主题 | Sketch 源文件 `TAPIN UI.sketch（2026-11）`、组件库与页面标注、响应式断点规范 |
| 技术架构与数据规则 | 已核实 | React 18.3.1 + Vite PWA；Supabase Auth/Postgres/Realtime/Edge Functions/pg_cron/pg_net/Vault；本地优先 + 增量同步 + 冲突表 + RLS | 架构决策记录（ADR）、环境划分、容量与成本预算 |
| 各模块验收标准 | 缺失 | 无 | 全模块验收标准与测试用例 |

### 4.1 按现状记录、本阶段不改动的既有决策

以下为线上产物中已落地、且用户明确“不得擅自更改”的实现决策：

1. 后端使用 Supabase 项目 `cafe`，Postgres 17 + RLS。
2. 本地优先数据模型：`payload + version + server_seq + 软删除`，服务端 `sync_changes` / `sync_conflicts`。
3. Edge Functions 承担 AI 对话、房间 AI 调度、房间 AI 配置、推送 tick。
4. 房间 AI 的第三方 Key 使用 Supabase Vault 托管。
5. AI 前端调用必须是同源 `/api/` 代理，模型密钥不得进入前端。
6. 通知即学习入口：Web Push + 通知栏答题 + 每分钟服务端调度。
7. 房间码为 8 位字母或数字，支持本机模式与云端模式。
8. Web 端为 PWA，通过 TRAE 部署；生产域名为 `*.traesite.cn`。
9. UI 只允许引用语义 Token，禁止组件私有色值；品牌黄体系与 Sketch 基准。
10. 认证同时支持邮箱账号与匿名游客账号。

### 4.2 明确列为待补充（未找到，不编造）

- 正式 PRD、产品定位文档、用户画像、路线图。
- 学习算法与评级规则的数值定义。
- 词书/语料来源清单与版权授权文件。
- 各模块验收标准、测试计划。
- Android 原生工程、签名与发布信息。
- `TAPIN UI.sketch（2026-11）` 设计源文件。
- 前端与 Edge Functions 源码（GitHub 无）。
- `.env.example` 与环境变量说明文档。
- AI Provider 接入说明与 `/api` 代理服务代码/部署位置。
- 部署流水线、回滚与监控方案。

---

## 5. 技术方案建议

原则：**以线上可核实产物为基线做“只读重建”，不改变已确认的产品与技术决策**。

1. **仓库结构（建议）**
   ```
   apps/web            # React 18 + Vite + TS（PWA）
   apps/android        # 后续，WebView 壳 + 原生通知/TTS 桥
   packages/engine     # 学习引擎、评级、间隔算法（从现有 bundle 行为反推后固化）
   packages/dict       # 辞书引擎与语料构建
   packages/ui-tokens  # tapin-tokens.css v5 单一来源
   supabase/migrations # 线上 8 条迁移的只读导出基线
   supabase/functions  # 4 个 Edge Functions 源码
   docs/               # 本报告与后续 PRD/ADR/验收标准
   ```
2. **基线恢复方式**：使用 Supabase CLI（当前未安装）链接项目，仅执行 `db dump --schema public` 与函数源码导出；不执行 `db push`、不写生产库。
3. **环境隔离**：开发/预览使用独立 Supabase 项目或本地 Supabase；生产 `cafe` 仅用于对比与最终发布，禁止开发直连。
4. **配置管理**：新增 `.env.example`（仅变量名与说明）；前端仅保留 `VITE_SUPABASE_URL` 与 publishable key；服务端密钥仅放 Edge Secrets/Vault。
5. **AI 代理**：明确 `/api` 代理的部署载体（TRAE 站点函数、独立服务或 Supabase Function），否则线上 AI 功能不可用。
6. **质量门槛**：`typecheck + lint + unit + build` 作为合入门槛；每个模块在实现前先补验收标准。
7. **发布策略**：预览站验证后再发布生产；保留上一版本构建产物以便回滚。
8. **数据安全**：4 个 Edge Functions 均为 `verify_jwt=false`，必须确认函数内部已做身份与权限校验；复核时只读审阅，不直接修改线上配置。

---

## 6. 当前风险与待确认事项

| # | 风险 | 影响 | 建议动作 |
| --- | --- | --- | --- |
| R1 | GitHub 仓库无源码 | 无法直接进入开发；所有实现只能从线上产物反推 | 优先确认源码是否存在于旧沙盒/本地/其他仓库，再决定是否重建 |
| R2 | 无 PRD 与验收标准 | 需求理解与验收存在偏差，易重复返工 | 由产品方提供文档，或按本报告第 4 节逐项补齐 |
| R3 | 4 个 Edge Functions `verify_jwt=false` | 若函数内部校验不足，存在越权风险 | 只读审计函数鉴权逻辑；不在本阶段改配置 |
| R4 | 生产库已有 6 个真实账号与学习数据 | 开发误操作可能污染生产数据 | 建立独立开发/预发环境，开发禁用生产连接串 |
| R5 | 线上 `/api/*` 全部 404 | AI 解析、游客代理等功能在生产不可用或降级 | 确认代理服务归属与部署方式 |
| R6 | `gh` 未登录、GitHub API 403 | 无法用 API 做仓库管理/自动化 | 后续按需授权；当前 Git 拉取不受影响 |
| R7 | Android 无工程与 APK | 双端交付无法验证 | 确认 Android 现状与交付方式 |
| R8 | 设计源文件（Sketch）缺失 | UI 只能依据 Token 与线上页面还原，细节易偏差 | 索取 Sketch 或 Figma 源文件 |
| R9 | Supabase 区域 `ap-south-1` | 国内用户访问延迟可能偏高 | 评估读延迟与是否需要缓存/边缘代理 |
| R10 | 辞书语料约 19 MB | 首次加载与缓存压力 | 现有 SW 已缓存；后续评估分片与压缩 |
| R11 | 飞书 CLI 未配置 | 若产品资料在飞书文档中，当前无法检索 | 提供文档链接或完成授权后只读检索 |
| R12 | 无预发环境与回滚记录 | 发布风险集中 | 初始化阶段建立预览环境与版本化产物 |

### 需要用户确认的 5 个问题

1. TAPIN 的产品规划、PRD、设计稿目前存放在哪里（飞书文档 / 本地文件 / 其他仓库）？
2. 现有前端源码与 Edge Functions 源码是否在别处保存，还是需要按线上产物重建？
3. 是否允许新建一个独立的 Supabase 开发/预发项目（不触碰生产 `cafe`）？
4. Android 端当前的真实状态（是否有原生工程、由谁维护、发布渠道）？
5. 同源 `/api` AI 代理应由哪个载体部署（TRAE 站点 / 独立服务 / Supabase Function）？

---

## 7. 下一阶段工程初始化计划（待确认后执行）

| 阶段 | 内容 | 完成标准 |
| --- | --- | --- |
| P0 确认 | 回复第 6 节 5 个问题；确认资料位置与源码策略 | 决策记录写入 `docs/` |
| P1 仓库骨架 | 建立 `apps/web`、`packages/*`、`supabase/*`、`docs/*`；补 `.env.example`、README、贡献规范 | 空骨架可安装、可构建、可提交 |
| P2 后端基线 | 只读导出线上 schema 与 4 个函数源码；核对 RLS/鉴权；建立迁移基线 | 本地可起库，迁移可重放，生产零写入 |
| P3 前端基线 | 固化 `tapin-tokens.css v5`；搭建设计 Token 预览页与路由骨架 | 页面骨架可运行，Token 无私有色值 |
| P4 环境隔离 | 建立开发/预发 Supabase 与预览部署 | 开发环境不连接生产 |
| P5 质量与发布 | CI（typecheck/lint/test/build）、预览发布、回滚方案 | 每次提交自动校验，预览可访问 |
| P6 双端评估 | Android WebView 壳与原生桥（通知/日程/TTS）可行性验证 | 形成技术方案与工作量拆分 |
| P7 需求补齐 | 按模块补 PRD 与验收标准，评审通过后再开发 | 每模块“需求 + 验收”双签 |

> 本阶段仅完成检查与报告，不进入 P1 及之后的任何实施动作。

---

## 附录 A：本次核验的只读证据来源

- 沙盒：`uname`、工具版本、`env` 变量名、`ss -ltnp`、`df`
- Git：`git remote -v`、`branch -a`、`log`、`ls-tree`、`fetch --dry-run`
- Supabase Management API（只读）：项目、Auth 配置、Edge Functions、Secrets 名称、Storage、SQL 只读查询（迁移/表结构/策略/发布表/cron/计数）
- 线上站点：首页 HTML、`manifest.webmanifest`、`sw.js`、`tapin-tokens.css`、构建产物 JS、语料 HEAD、`/api/*` 状态码
- 飞书：`lark-cli auth status` 返回 `not_configured`（未做任何配置变更）

## 附录 B：未执行事项（遵守执行限制）

- 未部署、未发布、未覆盖线上站点。
- 未对生产数据库执行任何写操作（仅 SELECT 与只读 API）。
- 未生成、轮换或替换任何 API Key。
- 未新增或修改任何环境变量。
- 未修改 Edge Functions、Auth、RLS、cron 配置。
- 未提交或推送 Git。
- 未安装依赖、未初始化任何工程。
- 未删除任何现有资源。

# TAPIN｜Supabase 全新初始化方案（只读盘点 + 重置设计）

- 编制时间：2026-11-30 16:10（Asia/Shanghai）
- 项目：`cafe`（Project Ref `dkbomfnzpqtilfjztwpa`，区域 `ap-south-1`）
- 本阶段状态：**仅只读检查与方案设计，未执行任何删除、清空、覆盖、迁移、部署或密钥变更**
- 适用前提：沿用现有 Supabase 项目身份、Project URL 与 API Key 接入方式，不继承任何旧业务数据、账号、结构或逻辑

---

## 0. 结论摘要

1. **旧后端规模已完整盘点**：public 下 25 张表、1 个视图、51 个函数、17 个触发器、65 个索引、55 条 RLS 策略、8 条迁移记录；Auth 6 个账号；4 个 Edge Functions；2 个每分钟 cron；11 个 Vault 密钥；Storage 为空；Realtime 发布 3 张表。
2. **旧业务数据几乎为空**：真实内容只有 `learning_events` 8 行、`notes` 1 行、`study_sessions` 2 行、`user_progress` 8 行、`user_state` 45 行；房间、消息、推送、自定义词全部为 0。清理的数据损失主要在 **6 个账号**。
3. **最大风险不是数据，而是代码**：51 个函数、17 个触发器和 4 个 Edge Functions 的源码**不在 GitHub**，线上数据库是唯一副本。删除前必须先导出，否则后端逻辑不可恢复。
4. **备份能力不足**：`pitr_enabled=false`，API 返回的可恢复备份列表为空（`walg_enabled=true`）。当前恢复点只能依赖执行前的逻辑全量导出。
5. **建议分两批建设**：Batch 1 平台内核（账号档案、同步、通知、审计）不依赖产品细节，可先落地；Batch 2 领域模块（学习、辞书、AI、聊天室）等新 PRD 冻结后再建，避免二次返工。
6. **新 PRD 尚未提供**：本方案中所有领域表均为“技术候选”，标注为待确认，不作为已确认需求。

---

## 1. 当前资源完整清单

### 1.1 项目身份与连接

| 项 | 值 | 是否保留 |
| --- | --- | --- |
| 项目名 | `cafe` | 保留 |
| Project Ref | `dkbomfnzpqtilfjztwpa` | 保留 |
| Project URL | `https://dkbomfnzpqtilfjztwpa.supabase.co` | **保留，不变** |
| 区域 | `ap-south-1` | 保留（不可变更） |
| 状态 | `ACTIVE_HEALTHY` | — |
| 数据库 | PostgreSQL 17.12，约 17 MB | 重建内容，保留实例 |
| 前端配置变量名 | `VITE_SUPABASE_URL`、`VITE_SUPABASE_PUBLISHABLE_KEY` | **保留接入方式** |
| 前端公钥类型 | `sb_publishable_*`（新版） | **保留，不轮换** |
| 历史 anon / service_role JWT | 由项目 JWT Secret 派生 | 保留，不轮换 |

### 1.2 PostgreSQL 对象总览

| 对象类型 | 数量 |
| --- | --- |
| 表（public） | 25 |
| 视图（public） | 1（`sync_changes`） |
| 函数（public） | 51 |
| 触发器（public） | 17 |
| 触发器（auth.users） | 1（`on_auth_user_created`） |
| 索引（public，含主键） | 65 |
| RLS 策略 | 55，覆盖 22 张表 |
| 启用 RLS 的表 | 25 / 25 |
| 序列（public） | 0（主键均为 uuid） |
| 事件触发器 | 0（`rls_auto_enable` 为普通函数） |
| 扩展 | `pg_cron`、`pg_net`、`pg_stat_statements`、`pg_trgm`、`pgcrypto`、`plpgsql`、`supabase_vault`、`uuid-ossp` |
| 迁移记录 | 8 |
| 已启用服务 schema | `auth`、`storage`、`realtime`、`vault`、`cron`、`net`（无 `graphql`、无 `supabase_functions`） |

### 1.3 表清单（含精确行数）

| # | 表 | 行数 | 域 | 说明 |
| --- | --- | --- | --- | --- |
| 1 | `profiles` | 6 | 账号 | 用户档案，主键关联 `auth.users` |
| 2 | `user_devices` | 3 | 账号 | 设备登记 |
| 3 | `user_state` | 45 | 同步 | 用户级键值状态 |
| 4 | `user_progress` | 8 | 学习 | 学习进度 |
| 5 | `learning_events` | 8 | 学习 | 学习事件流 |
| 6 | `study_queue` | 0 | 学习 | 学习队列 |
| 7 | `study_sessions` | 2 | 学习 | 学习会话 |
| 8 | `session_settlements` | 0 | 学习 | 会话结算 |
| 9 | `custom_words` | 0 | 学习 | 自定义词 |
| 10 | `notes` | 1 | 内容 | 笔记 |
| 11 | `note_links` | 0 | 内容 | 笔记关联 |
| 12 | `sync_changes`（视图） | — | 同步 | 多表 UNION 的变更流 |
| 13 | `sync_conflicts` | 0 | 同步 | 冲突记录 |
| 14 | `notification_preferences` | 0 | 通知 | 通知偏好 |
| 15 | `push_subscriptions` | 0 | 通知 | Web Push 订阅 |
| 16 | `push_outbox` | 0 | 通知 | 推送待发队列 |
| 17 | `push_deliveries` | 0 | 通知 | 投递结果 |
| 18 | `rooms` | 0 | 聊天室 | 房间 |
| 19 | `room_members` | 0 | 聊天室 | 成员 |
| 20 | `room_messages` | 0 | 聊天室 | 消息 |
| 21 | `room_topics` | 0 | 聊天室 | 话题 |
| 22 | `room_memory` | 0 | 聊天室 | 房间记忆 |
| 23 | `room_context_snapshots` | 0 | 聊天室 | 上下文快照 |
| 24 | `room_ai_configs` | 0 | 聊天室 AI | 房间 AI 配置 |
| 25 | `room_ai_runs` | 0 | 聊天室 AI | AI 运行记录 |
| 26 | `room_ai_secrets` | 0 | 聊天室 AI | Vault 密钥引用（0 行，但 Vault 内有 7 个孤存密钥） |

> 合计 25 张表 + 1 个视图。旧结构以 `payload jsonb` 为主，业务列较少，属于“通用同步表”设计。

### 1.4 函数清单（public，51 个）

| 分组 | 函数 |
| --- | --- |
| 账号 | `handle_new_user`、`is_registered`、`touch_device` |
| 同步 | `sync_pull`、`sync_push`、`touch_sync_row`、`merge_progress_payload`、`jbig` |
| 推送 | `push_register_subscription`、`push_unregister_subscription`、`push_prepare_tick`、`push_claim_outbox`、`push_invoke_tick`、`push_in_dnd`、`push_touch_updated_at`、`push_cancel_daily_on_settlement` |
| 房间 | `create_chat_room`、`join_chat_room`、`leave_chat_room`、`rename_chat_room`、`generate_room_code`、`rotate_room_code`、`is_room_member`、`is_room_owner`、`list_room_members`、`remove_room_member`、`list_room_messages`、`send_room_message`、`delete_room_message`、`mark_room_read`、`search_room_messages`、`touch_chat_row` |
| 房间 AI | `get_room_ai_config`、`admin_save_room_ai_config`、`admin_room_ai_member_names`、`admin_mark_room_ai_verified`、`sync_room_ai_enabled`、`enqueue_room_ai_run`、`claim_room_ai_run`、`start_room_ai_run`、`finish_room_ai_run`、`finish_room_ai_run_failure`、`cancel_room_ai_run`、`room_ai_invoke_tick`、`room_ai_read_secret`、`room_memory_sources_valid`、`propose_room_memory`、`confirm_room_memory`、`load_room_memory_for_context` |
| 安全 | `rls_auto_enable`（辅助函数） |

> 未获取函数体全文；执行阶段前需用 `pg_get_functiondef` 全量导出。

### 1.5 触发器（18 个）

- public 17 个：分布于 `profiles`、`user_state`、`user_progress`、`notes`、`study_sessions`、`sync_conflicts`、`push_*`、`room_*` 等表，承担 `updated_at` 刷新、同步时间戳、推送入队、房间计数等职责。
- auth 1 个：`on_auth_user_created` → `public.handle_new_user()`，在新用户注册时自动建档案。

### 1.6 索引（65 个）

覆盖主键、外键、`(user_id, updated_at)`、房间消息分页、全文/模糊检索（`pg_trgm`）等。旧索引全部随表删除，不单独保留。

### 1.7 迁移记录（8 条）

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

> 迁移文件本身不在仓库中，仅存在数据库记录表里；**无法从 Git 重放**。

### 1.8 Auth

| 项 | 值 |
| --- | --- |
| 用户总数 | 6 |
| 匿名用户 | 5 |
| 注册用户 | 1（邮箱已确认） |
| `auth.identities` | 1（email） |
| `auth.sessions` | 6 |
| `refresh_tokens` | 26 |
| 邮箱确认 | 关闭（`mailer_autoconfirm=true`） |
| 匿名登录 | 开启 |
| JWT 有效期 | 3600s |
| Site URL | `https://37mgsd3u5ed8lucwl1a.traesite.cn`（旧生产站） |
| 回调白名单 | 旧生产域名 + `http://localhost:5174` 及子路径 |
| 邮件模板 | 已按 TAPIN 品牌定制（确认/恢复等） |
| 验证码 | 已启用（hCaptcha 相关配置存在） |
| 第三方登录 | 未启用（仅 email） |
| MFA | 未启用的证据不足以判定，执行前需在控制台确认 |

### 1.9 RLS 与权限

- 25/25 表启用 RLS；55 条策略覆盖 22 张表（`sync_changes` 为视图，无策略）。
- 策略主体均为 `authenticated`；`anon` 在 public 下**没有任何表级授权**（默认拒绝，安全基线较好）。
- 仍存在两类需在新方案中修正的问题：
  1. 4 个 Edge Functions 全部 `verify_jwt=false`；
  2. 视图 `sync_changes` 需确认 `security_invoker` 设置，否则可能以视图属主权限绕过基表 RLS（本次未读到 `reloptions`，执行前必须复核）。

### 1.10 Edge Functions（4 个）

| 函数 | 版本 | 状态 | verify_jwt |
| --- | --- | --- | --- |
| `ai-chat` | v10 | ACTIVE | false |
| `chat-ai-config` | v8 | ACTIVE | false |
| `room-ai-worker` | v6 | ACTIVE | false |
| `push-tick` | v9 | ACTIVE | false |

- 源码只在 Supabase 侧，仓库无副本。
- 项目级 Secret 名称：`VAPID_SUBJECT`、`VAPID_PUBLIC_KEY`、`VAPID_PRIVATE_KEY`、`PUSH_TICK_SECRET`、`ROOM_AI_TICK_SECRET`、`SUPABASE_URL`、`SUPABASE_ANON_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、`SUPABASE_PUBLISHABLE_KEYS`、`SUPABASE_SECRET_KEYS`、`SUPABASE_JWKS`、`SUPABASE_DB_URL`。

### 1.11 Cron（2 个，均为每分钟）

| Job | 调度 | 作用 |
| --- | --- | --- |
| `tapin-push-tick` | `* * * * *` | 调 `push-tick` |
| `tapin-room-ai-tick` | `* * * * *` | 调 `room-ai-worker` |

两者均通过 `pg_net` 发起出站 HTTP，依赖 Vault/Secret 中的 tick 密钥。

### 1.12 Vault（11 个密钥）

- 4 个 tick 类：`PUSH_TICK_SECRET`、`ROOM_AI_TICK_SECRET` 等。
- 7 个房间 AI 第三方 Key（`room_ai_secrets` 表本身为 0 行，说明是**孤存密钥**，对应房间已不存在）。
- Vault 值加密存储；`vault.decrypted_secrets` 仅 PostgreSQL 管理员角色可读。

### 1.13 Storage

- Buckets：0
- Objects：0
- 结论：**没有业务文件**，无迁移负担。前端 19 MB 辞书语料在静态站点 `/legacy/data/`，不在此项目内。

### 1.14 Realtime

- 发布表：`rooms`、`room_members`、`room_messages`
- 当前订阅连接：0
- 迁移后需重建发布配置，并把新增表按需加入。

### 1.15 其他已启用服务

| 服务 | 状态 |
| --- | --- |
| PostgREST | 启用（public schema 暴露） |
| Storage API | 启用，空 |
| Realtime | 启用，3 表发布 |
| Auth | 启用，email + anonymous |
| Edge Functions | 启用，4 个 |
| pg_cron / pg_net | 启用 |
| Vault (pgsodium) | 启用，11 密钥 |
| pg_graphql | 未启用 |
| Database Webhooks | 未启用（无 `supabase_functions` schema） |
| Log Drains / 只读副本 | 未发现配置 |

---

## 2. 需要清理的资源清单

### 2.1 必须删除（旧 TAPIN 业务）

| 类别 | 对象 | 数量 | 删除方式 |
| --- | --- | --- | --- |
| 表 | public 全部 25 张表 | 25 | `drop schema public cascade` |
| 视图 | `sync_changes` | 1 | 随 schema |
| 函数 | public 全部 51 个 | 51 | 随 schema |
| 触发器 | public 17 个 + `auth.users` 1 个 | 18 | 随 schema / 单独 drop |
| 索引 | 65 个 | 65 | 随表 |
| 策略 | 55 条 | 55 | 随表 |
| 迁移记录 | `supabase_migrations.schema_migrations` 8 条 | 8 | 重建该 schema |
| 账号 | `auth.users` 6 个（5 匿名 + 1 邮箱） | 6 | 管理员删除 |
| 会话 | sessions 6、refresh_tokens 26、identities 1 | — | 级联删除 |
| Edge Functions | `ai-chat`、`chat-ai-config`、`room-ai-worker`、`push-tick` | 4 | `supabase functions delete` |
| Cron | `tapin-push-tick`、`tapin-room-ai-tick` | 2 | `cron.unschedule` |
| Vault | 11 个旧密钥 | 11 | `vault.delete_secret` |
| Realtime | 3 张表的发布关系 | 3 | `alter publication drop table` |
| 项目级 Secret | 5 个旧业务密钥（VAPID×3、tick×2），2 个 Supabase 内置密钥需保留 | 5 | `supabase secrets unset` |

> `SUPABASE_URL`、`SUPABASE_ANON_KEY`、`SUPABASE_SERVICE_ROLE_KEY`、`SUPABASE_DB_URL`、`SUPABASE_JWKS`、`SUPABASE_PUBLISHABLE_KEYS`、`SUPABASE_SECRET_KEYS` 属于项目基础设施，**不清理**。

### 2.2 需要重置而非删除（项目级配置）

| 配置 | 当前值 | 目标 |
| --- | --- | --- |
| Auth Site URL | 旧生产站 | 新 TAPIN 生产域名 |
| Auth Redirect Allow List | 旧域名 + localhost:5174 | 新域名 + 新本地端口 |
| 邮件模板 | TAPIN 旧品牌 | 按新品牌重制 |
| Auth Hook | 未发现 | 保持无 |
| 匿名登录 | 开启 | 按新 PRD 决定（建议保留游客模式） |
| hCaptcha | 已启用 | 确认密钥归属，必要时更换 |
| Realtime 发布 | 3 张旧表 | 新表重新发布 |
| 数据库扩展 | 8 个 | 保留 `pgcrypto`、`pg_trgm`、`pg_net`、`pg_cron`、`supabase_vault`、`uuid-ossp`，按需保留 `pg_stat_statements` |

### 2.3 建议保留

| 资源 | 理由 |
| --- | --- |
| Supabase 项目本体、Project Ref、Project URL | 用户明确要求保留 |
| `sb_publishable_*` 公钥与历史 anon key | 保留 API 接入方式，不轮换 |
| service_role key | 仅服务端使用，保留 |
| 区域、组织归属、账单关系 | 不随数据库重建变化 |
| `auth` / `storage` / `realtime` 等系统 schema | 平台托管，不动 |
| Storage 空桶状态 | 无需操作 |

### 2.4 需用户确认后才处理

| 资源 | 备选处理 |
| --- | --- |
| 6 个旧账号 | 直接删除 / 先导出再删 / 保留只读归档表 |
| 7 个孤存房间 AI Key | 直接删除 / 先在供应商侧吊销 |
| VAPID 密钥对 | 复用（旧订阅已无效）/ 重新生成 |
| 旧邮件模板文案 | 复用并改品牌 / 全部重写 |
| 旧生产前端站点 | 切维护页 / 继续在线（会立即报错） |
| 19 MB 辞书语料 | 属于前端静态资产，不在本次范围；新项目是否复用需产品与版权确认 |

---

## 3. 新 TAPIN 目标数据库及后端架构

> **前置说明**：新 TAPIN PRD 尚未提供。以下 Batch 1 为不依赖产品细节的平台内核，可直接落地；Batch 2 为按第一阶段已确认的产品范围（学习引擎与辞书、AI 与聊天室、通知、Web + Android）推导的**技术候选**，必须经 PRD 评审后冻结，不得视为已确认需求。

### 3.1 设计原则

1. **项目不变、库重置**：保留 Project Ref / URL / Key，清空并重建内容。
2. **默认拒绝**：`anon` 无任何表权限；所有业务表强制 RLS；跨用户访问一律拒绝。
3. **类型化优先**：核心实体使用强类型列，`jsonb` 只用于真正的半结构化内容（消息体、笔记正文、AI 上下文），不再使用“万能 payload 表”。
4. **本地优先**：离线可用，服务端提供增量拉取/推送与显式冲突记录。
5. **内部逻辑不暴露**：内部函数放 `app` schema，仅 RPC 包装器放 `public`；`SECURITY DEFINER` 必须固定 `search_path`。
6. **密钥不出服务端**：第三方 Key 只存 Vault，Edge Function 运行时读取。
7. **可重放**：所有结构变更必须落为编号迁移；空库可一键重建到同一状态。
8. **可回滚**：每个迁移配套 down 脚本；执行前有可验证的全量备份。

### 3.2 Schema 分层

| Schema | 用途 | 是否暴露给 PostgREST |
| --- | --- | --- |
| `public` | 客户端可访问的表与 RPC | 是 |
| `app` | 内部函数、视图、辅助逻辑 | 否 |
| `audit` | 审计日志 | 否 |
| `extensions` | 扩展 | 否 |
| `supabase_migrations` | 迁移记录 | 否 |

### 3.3 Batch 1：平台内核（建议先建）

| 表 | 关键列 | 说明 |
| --- | --- | --- |
| `public.profiles` | `id uuid PK → auth.users`、`display_name`、`avatar_url`、`locale`、`timezone`、`created_at`、`updated_at` | 注册触发器自动创建 |
| `public.user_devices` | `id`、`user_id`、`device_id`、`platform`（web/android）、`app_version`、`last_seen_at`、`unique(user_id, device_id)` | 设备与推送目标 |
| `public.change_log` | `seq bigint identity PK`、`user_id`、`entity`、`record_id`、`op`、`version`、`payload jsonb`、`created_at` | 同步单一变更流 |
| `public.sync_conflicts` | `id`、`user_id`、`entity`、`record_id`、`incoming`、`existing`、`resolution`、`created_at` | 冲突留痕 |
| `public.notification_preferences` | `user_id PK`、`daily_reminder`、`weekly_summary`、`dnd_start`、`dnd_end`、`timezone` | 通知偏好 |
| `public.push_subscriptions` | `id`、`user_id`、`endpoint unique`、`p256dh`、`auth`、`disabled`、`failure_count`、`last_success_at` | Web Push |
| `public.notification_jobs` | `id`、`user_id`、`kind`、`dedupe_key unique`、`payload`、`scheduled_at`、`status`、`attempts` | 待发队列 |
| `public.notification_deliveries` | `id`、`job_id`、`subscription_id`、`status`、`status_code`、`error`、`created_at` | 投递审计 |
| `audit.events` | `id bigserial`、`actor_id`、`action`、`entity`、`entity_id`、`meta`、`created_at` | 安全审计，不暴露 |

### 3.4 Batch 2：领域模块（候选，待 PRD 冻结）

| 域 | 候选表 | 关键设计点 |
| --- | --- | --- |
| 内容 | `content_datasets`、`content_versions` | 辞书/词书以静态资产分发，库里只存版本号、校验和、发布状态 |
| 学习计划 | `study_plans`、`study_plan_days` | 每日新词/复习量、学习日、时区 |
| 复习调度 | `review_items` | `due_at`、`stability`、`difficulty`、`reps`、`lapses`、`last_grade`；算法待定（SM-2 或 FSRS） |
| 学习记录 | `study_sessions`、`study_answers` | `study_answers` 只追加，不做更新 |
| 统计 | `daily_stats` | 按用户时区聚合；可由物化视图或定时 rollup 生成 |
| 笔记 | `notes`、`note_links` | 正文用 `jsonb`，链接用关联表 |
| 自定义词 | `custom_entries` | 与正式词条分离，避免污染内容表 |
| AI | `ai_threads`、`ai_messages`、`ai_runs`、`ai_usage_daily` | `ai_runs` 有状态机与幂等键；用量按天聚合 |
| 聊天室 | `rooms`、`room_members`、`room_messages`、`room_read_state` | `room_messages` 单调递增 `seq`，Realtime 只发布消息表 |
| 房间 AI | `room_ai_policies`（可选） | 只存策略，密钥仅 Vault 引用 |

### 3.5 数据规则

| 规则 | 约定 |
| --- | --- |
| 时间 | 一律 `timestamptz` UTC 存储；按用户 `timezone` 计算“今天” |
| 主键 | 服务端实体 `uuid default gen_random_uuid()`；离线创建实体用客户端 ULID `text` |
| 软删除 | 仅同步表保留 `deleted boolean` + tombstone；其余硬删除 |
| 并发 | 同步表使用 `version bigint` 乐观锁；冲突写 `sync_conflicts`，不静默覆盖 |
| 命名 | 表复数 snake_case；外键 `<entity>_id`；索引 `idx_<table>_<cols>` |
| 枚举 | 优先 `text + check`，便于后续扩展；避免频繁 `alter type` |
| 大对象 | 不进数据库；辞书语料走静态资产/CDN |
| 审计 | 敏感操作（删除账号、改权限、房间管理）写 `audit.events` |

### 3.6 安全模型

| 层 | 措施 |
| --- | --- |
| 数据库 | 所有 `public` 表启用 RLS；`anon` 零表权限；`authenticated` 仅按 `auth.uid()` 过滤 |
| 函数 | `SECURITY DEFINER` 仅用于必要 RPC；`set search_path = ''`；`revoke execute from public, anon` |
| 视图 | 统一 `security_invoker = true`，避免绕过基表 RLS |
| Edge Functions | 默认 `verify_jwt=true`；仅调度型函数用共享密钥头，且密钥存 Vault |
| Storage | 桶默认私有；对象路径以 `user_id/` 前缀 + 策略校验 |
| 密钥 | 第三方 Key 只存 Vault；前端只持有 publishable key |
| 审计 | 管理动作、越权尝试、批量导出留痕 |

### 3.7 迁移与回滚机制

- 目录：`supabase/migrations/<timestamp>_<name>.sql`（只前进）
- 回滚：`supabase/rollback/<同一 timestamp>_<name>.down.sql`（人工执行）
- 基线标签：`v0.1.0-platform`、`v0.2.0-domain`
- 校验：CI 中 `supabase db lint` + 空库重放 + schema diff（应为 0）
- 发布：先本地/预发重放，再 `supabase db push` 到目标项目
- 禁止：手工在控制台 SQL Editor 改生产结构（除应急，且必须回填迁移文件）

---

## 4. 清理和初始化执行顺序

> 以下为**待批准的执行计划**，本阶段不执行。总原则：先备份、再冻结、先删函数后删数据、先建结构后开流量。

### 阶段 G0：准备与备份（可回滚，不影响线上）

| 步骤 | 动作 | 产出 |
| --- | --- | --- |
| G0.1 | 安装 Supabase CLI（沙盒当前未安装）并 `supabase link --project-ref dkbomfnzpqtilfjztwpa` | 可执行 CLI |
| G0.2 | `supabase db dump --schema public,auth -f backup_schema.sql` | 结构 + 函数 + 触发器 + 策略 |
| G0.3 | `supabase db dump --data-only --schema public,auth -f backup_data.sql` | 业务数据 + 账号 |
| G0.4 | 导出全部函数体：`select pg_get_functiondef(oid)` | 51 个函数源码 |
| G0.5 | `supabase functions download` 4 个函数 | 源码 |
| G0.6 | 导出 Auth 配置 JSON、cron 定义、Vault 密钥名、Realtime 发布表 | 配置快照 |
| G0.7 | 在临时库/临时项目重放 G0.2–G0.3，核对行数与对象数 | **备份可恢复证明** |
| G0.8 | 记录基线指标（对象数、行数、函数数） | 验收对照表 |

### 阶段 G1：冻结与止损

| 步骤 | 动作 |
| --- | --- |
| G1.1 | 关闭 Auth 注册（`disable_signup=true`），避免重置期间新增账号 |
| G1.2 | 前端切维护页（或下线旧站点路由），避免用户写入 |
| G1.3 | 立即删除 4 个 `verify_jwt=false` 的 Edge Functions，消除暴露面 |
| G1.4 | 保留只读窗口 24h，观察是否有遗漏调用方 |

### 阶段 G2：清理

严格按依赖顺序：

1. `cron.unschedule('tapin-push-tick')`、`cron.unschedule('tapin-room-ai-tick')`
2. `drop trigger on_auth_user_created on auth.users`
3. 删除 4 个 Edge Functions
4. 删除 `auth.users` 全部 6 个账号（级联 sessions / refresh_tokens / identities）
5. `drop schema public cascade; create schema public;`
6. 重建 `supabase_migrations` schema（清空 8 条旧记录）
7. 删除 11 个 Vault 密钥
8. 从 `supabase_realtime` publication 移除 3 张旧表
9. 清理 5 个旧项目级 Secret（保留 Supabase 内置 7 个）
10. `notify pgrst, 'reload schema'`
11. 重置 Auth Site URL / 回调白名单 / 默认模板

### 阶段 G3：初始化

| 顺序 | 迁移 | 内容 |
| --- | --- | --- |
| 1 | `0001_extensions` | 扩展、schema（`app`、`audit`）、角色授权基线 |
| 2 | `0002_platform_tables` | profiles、devices、change_log、sync_conflicts、通知 4 表、audit |
| 3 | `0003_platform_rls` | 全部 RLS 策略 + 默认拒绝 |
| 4 | `0004_platform_functions` | 注册触发器、`sync_pull`/`sync_push`、推送注册/领取、审计 |
| 5 | `0005_grants` | 函数 EXECUTE 收敛、`security_invoker` 视图 |
| 6 | `0006_realtime` | 按需发布（Batch 1 可为空） |
| 7 | `0100_domain_*` | Batch 2，PRD 冻结后执行 |

随后：

- `supabase secrets set`：新 VAPID、新 tick 密钥、AI Provider Key
- `supabase functions deploy`：新函数集（默认 `verify_jwt=true`）
- `cron.schedule`：新调度任务
- Storage：按需建桶 + 私有策略
- Auth：Site URL、回调、模板、验证码、匿名登录策略
- 恢复前端流量，灰度验证

### 阶段 G4：验收与收尾

- 执行第 6 节验收 SQL 与端到端用例
- 固化迁移 + 回滚脚本 + 运行手册
- 删除临时凭据、临时库
- 输出《TAPIN 后端 v0.1.0 交付说明》

---

## 5. 数据不可恢复风险说明

| # | 风险 | 影响 | 可恢复性 | 缓解 |
| --- | --- | --- | --- | --- |
| R1 | 删除 6 个 Auth 账号 | 用户无法登录，账号永久消失 | 仅能靠 G0.3 的 `auth` 数据导出恢复；密码哈希可随 dump 保留 | 先导出并在临时库验证登录；删除前书面确认 |
| R2 | 删除 51 个函数 / 17 个触发器 | 后端逻辑唯一副本消失 | 仅靠 G0.2/G0.4 导出；无 Git 副本 | **强制**先导出 `pg_get_functiondef` 并入库归档 |
| R3 | 删除 4 个 Edge Functions | AI/推送逻辑消失 | 仅靠 `functions download` | 同上，且导出后需能在本地跑通 |
| R4 | 删除 11 个 Vault 密钥 | 第三方 Key 丢失 | `vault.decrypted_secrets` 可读，但需 postgres 角色；否则不可逆 | 先导出加密值或明文到离线保管；供应商侧确认 |
| R5 | 无 PITR | 只能恢复到最近一次逻辑备份 | `pitr_enabled=false` | 执行前确认是否可开启；否则 RPO = 备份时刻 |
| R6 | 备份列表为空 | 无可直接回滚的时间点 | `backups=[]` | 执行前必须做一次“备份→临时库恢复”演练并留证 |
| R7 | 删除 production 数据影响在线用户 | 旧站立即不可用 | 前端可回滚，数据需还原 | 维护窗口 + 维护页 + 提前公告 |
| R8 | `drop schema public cascade` | 视图、函数、触发器、索引、策略全没 | 只能靠 dump | 先在同版本临时库演练两次 |
| R9 | Realtime 发布重建 | 旧订阅断开 | 客户端重连即可 | 无需数据恢复 |
| R10 | 旧邮件模板被覆盖 | 旧文案丢失 | 靠 G0.6 配置快照 | 先导出模板文本 |
| R11 | 7 个孤存 AI Key 仍在计费 | 成本与安全风险 | 删除不可逆 | 先在供应商侧吊销，再删 Vault |
| R12 | Storage | 无文件，风险为 0 | — | 无需操作 |

**结论**：本次操作对“数据”的损失很小（真实业务行数 < 100），对“代码与配置”的损失风险很高。**先导出、再验证、后删除**是唯一安全路径。

---

## 6. 执行前置条件和验收标准

### 6.1 前置条件（全部满足才可进入 G1）

| # | 条件 | 判定 |
| --- | --- | --- |
| P1 | 用户书面批准本方案与维护窗口 | 明确回复 |
| P2 | G0 备份完成，并在临时库成功重放 | 对象数、行数一致 |
| P3 | 51 个函数体与 4 个 Edge Function 源码已归档 | 文件清单齐全 |
| P4 | Auth 6 个账号已导出，且确认“同意删除” | 书面确认 |
| P5 | 11 个 Vault 密钥的处置方式已确认（删除/吊销/迁移） | 书面确认 |
| P6 | 新 PRD 或至少 Batch 1 范围已评审 | 签字/确认 |
| P7 | 新前端维护页与回滚方案就绪 | 可立即切换 |
| P8 | Supabase CLI 可用、DB 密码可用、网络可达 | 连通性测试通过 |
| P9 | 确认无其他系统复用该项目（旧站除外） | 调用方清单 |
| P10 | PITR 是否开启已决策 | 记录在案 |

### 6.2 验收标准

| # | 验收项 | 判定方法 | 通过标准 |
| --- | --- | --- | --- |
| A1 | 项目身份未变 | 读取项目元数据 | Ref / URL / 区域与重置前一致 |
| A2 | Key 接入未变 | 用 publishable key 调 REST | 200；前端变量名不变 |
| A3 | 旧结构清除 | 查询 `pg_class` / `pg_proc` | public 下无旧表名、无旧函数名 |
| A4 | 旧账号清除 | `select count(*) from auth.users` | 0 |
| A5 | 旧函数清除 | Functions API | 旧 4 个 slug 不存在 |
| A6 | 旧 cron 清除 | `select * from cron.job` | 仅新任务，旧 2 个不存在 |
| A7 | 旧密钥清除 | `vault.secrets` + Secrets API | 仅新密钥 |
| A8 | 迁移可重放 | 空库执行全部 migrations | 0 error；schema diff = 0 |
| A9 | RLS 完整 | 统计 | 25/25（或新表 100%）启用；`anon` 表权限 0 |
| A10 | 函数安全 | 检查 `prosecdef` 与 `proconfig` | 所有 definer 函数 `search_path` 固定；`anon` 无 EXECUTE |
| A11 | 视图安全 | 检查 `reloptions` | 所有视图 `security_invoker=true` |
| A12 | 认证流程 | 端到端 | 注册/登录/登出/找回/游客 全部通过 |
| A13 | 越权测试 | 双账号交叉访问 | 全部 403/空结果 |
| A14 | 同步正确性 | 离线改→上线→拉取 | 无丢失；冲突进入 `sync_conflicts` |
| A15 | 推送链路 | 测试订阅 + 触发 | 收到通知；`notification_deliveries` 有记录 |
| A16 | 性能 | `pg_stat_statements` | 热路径 p95 < 100ms，无全表扫描 |
| A17 | 安全顾问 | Supabase Advisors | 无 high/critical |
| A18 | 文档 | 交付物检查 | 迁移、回滚、运行手册齐备 |

---

## 附录 A：拟执行脚本骨架（本阶段未执行）

### A.1 备份

```bash
supabase link --project-ref dkbomfnzpqtilfjztwpa
supabase db dump --schema public,auth -f backup/schema.sql
supabase db dump --data-only --schema public,auth -f backup/data.sql
supabase functions download ai-chat chat-ai-config room-ai-worker push-tick
```

```sql
-- 函数体归档
select p.proname, pg_get_functiondef(p.oid)
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public';
```

### A.2 清理（G2）

```sql
select cron.unschedule('tapin-push-tick');
select cron.unschedule('tapin-room-ai-tick');

drop trigger if exists on_auth_user_created on auth.users;

delete from auth.users;              -- 级联 sessions / identities / refresh_tokens

drop schema public cascade;
create schema public;
grant usage on schema public to anon, authenticated, service_role;

drop schema if exists supabase_migrations cascade;
create schema supabase_migrations;

alter publication supabase_realtime drop table public.rooms;
alter publication supabase_realtime drop table public.room_members;
alter publication supabase_realtime drop table public.room_messages;

notify pgrst, 'reload schema';
```

```bash
supabase functions delete ai-chat
supabase functions delete chat-ai-config
supabase functions delete room-ai-worker
supabase functions delete push-tick
supabase secrets unset VAPID_SUBJECT VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY PUSH_TICK_SECRET ROOM_AI_TICK_SECRET
```

### A.3 初始化（G3）

```sql
-- 0001_extensions
create schema if not exists app;
create schema if not exists audit;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema extensions;
create extension if not exists supabase_vault with schema vault;

revoke all on schema public from anon;
grant usage on schema public to authenticated, service_role;
alter default privileges in schema public revoke all on tables from anon;
```

```sql
-- 0002_platform_tables（示例：profiles）
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  locale text not null default 'zh-CN',
  timezone text not null default 'Asia/Shanghai',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create policy profiles_select_own on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy profiles_update_own on public.profiles
  for update to authenticated using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);
```

```sql
-- 0004_platform_functions（注册触发器）
create or replace function app.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', 'TAPIN 用户'))
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function app.handle_new_user() from public, anon;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_user();
```

### A.4 回滚

```bash
# 结构回滚：按 timestamp 逆序执行 down 脚本
psql "$SUPABASE_DB_URL" -f supabase/rollback/20261201090000_0001_extensions.down.sql
# 灾难回滚：清空后重放 G0 备份
drop schema public cascade; create schema public;
psql "$SUPABASE_DB_URL" -f backup/schema.sql
psql "$SUPABASE_DB_URL" -f backup/data.sql
```

---

## 附录 B：验收 SQL 速查

```sql
-- 对象数量
select relkind, count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' group by 1;

-- RLS 覆盖
select count(*) filter (where relrowsecurity) as rls_on, count(*) as total
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='r';

-- anon 表权限（应为 0）
select count(*) from information_schema.role_table_grants
where table_schema='public' and grantee='anon';

-- 未固定 search_path 的 definer 函数（应为 0）
select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.prosecdef
  and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%');

-- 未启用 security_invoker 的视图（应为 0）
select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind='v'
  and not exists (select 1 from unnest(coalesce(c.reloptions,'{}')) o where o='security_invoker=true');

-- 旧对象残留（应为 0）
select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('sync_pull','push_claim_outbox','create_chat_room','room_ai_read_secret');
```

---

## 附录 C：待确认事项

| # | 问题 | 影响 |
| --- | --- | --- |
| Q1 | 是否批准按“现有项目原地重置”执行（而非新建项目） | 决定 Project URL / Key 是否变化 |
| Q2 | 6 个旧账号：直接删除，还是先导出并保留离线归档？ | 涉及数据删除合规 |
| Q3 | 7 个孤存房间 AI Key：先供应商侧吊销再删，还是直接删？ | 成本与安全 |
| Q4 | 是否接受执行期间的停机窗口（旧站不可用） | 发布安排 |
| Q5 | 是否可开启 PITR 或至少完成一次备份恢复演练 | 回滚能力 |
| Q6 | 新 PRD 何时可提供？Batch 2 是否延后？ | 决定先建平台内核还是全量建表 |
| Q7 | 开发/预发环境采用本地 CLI（需 Docker）还是新建独立 Supabase 项目？ | 环境隔离方式 |
| Q8 | VAPID 是否复用旧密钥对？ | 推送迁移 |
| Q9 | 19 MB 辞书语料是否在新项目中复用？ | 内容资产与版权 |

---

## 附录 D：本阶段合规声明

- 未执行任何 `drop`、`truncate`、`delete`、`update`、`insert`。
- 未修改 Auth 配置、RLS、函数、cron、Vault、Storage、Realtime。
- 未部署、未删除、未覆盖任何资源。
- 未生成、轮换或替换任何 Key。
- 未提交 Git。
- 所有数据库访问均为只读查询；文中未输出任何密钥实际值。

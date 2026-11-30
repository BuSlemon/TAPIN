# TAPIN 技术架构（重建版）

- 版本：v0.3（单包结构、前端先行顺序、API 契约边界）
- 日期：2026-12-01
- 状态：W0 架构评审前草案
- 约束：不继承旧代码、旧迁移、旧测试结论；保留已确认的技术决策与视觉约束

## 1. 架构原则

1. **全新基线**：新仓库、新迁移、新测试、新构建产物；旧实现只作为行为证据。
2. **本地优先**：本地数据库是客户端主要读写路径；网络失败不阻塞核心学习。
3. **服务端权威**：同步、权限、AI、推送以服务端为准；客户端不持有服务端密钥。
4. **最小权限**：RLS 全覆盖；Edge Functions 默认校验身份；Vault 托管第三方密钥。
5. **同源 AI**：浏览器只访问同源 `/api`，不直连模型供应商。
6. **双端一致**：PC Web 与 Android 共享业务代码；平台差异隔离在适配层。
7. **可验证**：每个阶段必须有可重复的构建、测试、备份、恢复与下载校验。
8. **前端先行**：W1–W4 完成设计系统、全部页面、交互与前端验收，并冻结 API 契约；W4 未签字不得开始 W5 后端建设与部署。

## 2. 系统上下文

```text
┌──────────────────────────────┐        ┌──────────────────────────────┐
│ Android App                  │        │ PC Web (PWA)                 │
│ Capacitor WebView            │        │ React + Vite + TS            │
│ Native Notification / TTS    │        │ Service Worker / Web Push    │
└──────────────┬───────────────┘        └──────────────┬───────────────┘
               │                                       │
               │        HTTPS / Same-origin /api       │
               ▼                                       ▼
┌───────────────────────────────────────────────────────────────────────┐
│ TRAE 部署的 Web 站点 + 同源 /api 代理                                  │
│ - 静态资源、PWA、SPA 路由                                              │
│ - /api 反向代理到 Supabase Edge Functions                              │
└──────────────────────────────┬────────────────────────────────────────┘
                               │
                               ▼
┌───────────────────────────────────────────────────────────────────────┐
│ Supabase                                                              │
│ Auth │ Postgres + RLS │ Realtime │ Edge Functions │ pg_cron │ Vault   │
│      │                 │          │ ai-chat       │ push-tick         │
│      │                 │          │ chat-ai-config│ room-ai-worker    │
└──────────────────────────────┬────────────────────────────────────────┘
                               │
                               ▼
┌───────────────────────────────────────────────────────────────────────┐
│ AI Provider（仅服务端访问）                                            │
│ 模型密钥存 Edge Secrets / Vault；浏览器不可见                          │
└───────────────────────────────────────────────────────────────────────┘
```

## 3. 前端架构

### 3.1 技术栈（已确认）

- React 18 + Vite + TypeScript
- React Router
- Framer Motion（与既有 Motion Token 对齐）
- Dexie（IndexedDB 本地优先）
- supabase-js（认证、数据、Realtime、Functions）
- PWA Manifest + Service Worker

### 3.2 分层

```text
src/app        AppFrame、会话与主题 Provider、启动引导、错误边界
src/router     路由表与路由守卫
src/pages      路由级页面（只做编排）
src/features   领域功能（study、review、dictionary、notes、ai、rooms、notifications）
src/components 业务组件与设计系统原语
src/domain     学习引擎、评级、队列、题型生成、词书查询（纯函数）
src/data       Dexie schema、仓储接口、Mock 实现、outbox、同步引擎、远程适配
src/ai         提示词、上下文组装、输出过滤、AI 调用封装
src/platform   Web / Android 能力适配（通知、TTS、分享、文件）
src/contracts  API 契约类型、错误码、DTO 映射
src/styles     设计 Token、全局样式、主题
src/motion     动效 Token 与预设
src/lib        通用工具、常量、诊断
```

规则：

- 页面不得直接调用 `supabase-js`；统一通过 `src/data` 的仓储与服务适配层。
- 学习算法只存在于 `src/domain`，UI 不得复制评分或间隔逻辑。
- 设计 Token 只存在于 `src/styles` 与 `src/motion`，业务组件不得写私有色值。
- 平台差异通过 `src/platform` 适配层隔离（Web / Android）。
- W2/W3 只使用 `src/data/mock`，不得发起真实 Supabase 请求；W6 起替换为远程仓储。

### 3.3 数据流

```text
UI 事件
  → feature action
  → src/data 事务（业务表 + outbox）
  → UI 通过 liveQuery 立即更新
  → sync engine 异步推送
  → Supabase RPC / REST
  → server_seq / version 回写本地
  → 拉取增量并合并
```

### 3.4 路由与页面

路由清单以 PRD 第 6 节为准。路由级代码分割；辞书、AI、房间按需加载，避免首屏加载 19MB 级语料。

### 3.5 PWA

- `manifest.webmanifest`：standalone、portrait、图标、主题色、启动图。
- Service Worker：
  - 应用壳缓存与版本更新
  - 辞书语料按版本缓存
  - PC Web Push 事件与通知点击
- 更新策略：新版本提示后激活，避免学习中强制刷新。
- 离线回退页与网络状态提示。

### 3.6 状态管理

- 服务端/本地业务数据：Dexie + `liveQuery`，不引入第二套全局业务状态。
- 会话、主题、平台能力：React Context。
- 表单与临时 UI 状态：组件本地状态。
- 禁止把完整业务数据复制到全局 store。

### 3.7 错误与诊断

- 路由级 Error Boundary；错误上报仅包含错误码、路由、版本，不含密钥与完整用户内容。
- `/status` 展示连接、配置、数据集与构建版本，供开发与运维使用。

### 3.8 API 契约与 Mock 边界

- W2/W3 的页面与交互只依赖 `src/data` 仓储接口和 `src/contracts` 类型，不感知 Supabase。
- W4 冻结 `docs/api/openapi.yaml`、错误信封、分页、幂等键、认证头、同步协议与 `src/contracts`。
- W5 后端只按冻结契约实现；契约变更必须新增版本并登记，不得静默改动。
- W6 用远程仓储替换 Mock 仓储，页面与领域层代码不应因切换后端而重写。

## 4. 后端架构

### 4.1 Supabase 能力（已确认）

- Postgres 17 + RLS
- Supabase Auth（邮箱 + 匿名）
- Realtime（房间与消息）
- Edge Functions（Deno）
- pg_cron + pg_net（定时任务）
- Vault（房间 AI 第三方密钥）
- Supabase CLI 管理迁移与函数

### 4.2 Edge Functions

| 函数 | 职责 | 调用方 | 身份校验 |
| --- | --- | --- | --- |
| `ai-chat` | 通用 AI 会话、知识卡片、用量 | 同源 `/api` 代理 | 用户 JWT + 配额 |
| `chat-ai-config` | 房间 AI 配置读写、连通性测试 | 同源 `/api` 代理 | 用户 JWT + 房间角色 |
| `room-ai-worker` | 房间 AI 调度、记忆与上下文 | pg_cron / 内部调用 | 服务端密钥 + 租约 |
| `push-tick` | 推送 outbox 扫描与投递 | pg_cron | 服务端密钥 + 幂等 |

硬性要求：

- 新项目不得复制旧函数 `verify_jwt=false` 的默认配置。
- 用户侧函数默认 `verify_jwt=true`；函数内部仍必须做资源级权限校验。
- 定时函数使用 Vault 中的服务端 JWT 或强随机密钥；密钥不写入仓库。
- 所有函数设置输入大小、超时、重试与速率限制。

### 4.3 同源 `/api` 代理

已确认：浏览器只调用同源 `/api`，模型密钥不得进入前端。

代理承载方式尚未确认，W0 必须在以下方案中选择：

| 方案 | 说明 | 优点 | 风险 |
| --- | --- | --- | --- |
| A. TRAE 站点反向代理 | 将 `/api/*` 转发到 Edge Functions | 同源天然满足；部署统一 | 需要平台支持自定义转发与超时 |
| B. 独立 BFF | 单独部署 Node/Deno BFF | 可控流式与限流 | 多一个运行单元与成本 |
| C. Supabase 自定义域名 | 将函数映射到 Web 子域 | 少一层代理 | 同源与 Cookie/CSRF 需重新设计 |

未选定前，W6 不得进入 AI 实现。

### 4.4 数据库角色

- `anon`：仅可读公开辞书内容；不可写用户数据。
- `authenticated`：通过 RLS 访问本人数据与所属房间。
- `service_role`：仅服务端使用；不进入客户端、不进入构建产物。
- 安全定义函数统一设置 `search_path`，避免注入与对象劫持。

### 4.5 定时任务

- `push-tick`：每分钟扫描推送 outbox。
- `room-ai-worker`：每分钟扫描待处理房间 AI 任务。
- 任务表必须有状态、租约、重试次数、幂等键与错误码。
- 定时任务失败不得阻塞用户请求；失败进入重试与告警。

### 4.6 环境隔离

| 环境 | 用途 | 数据 |
| --- | --- | --- |
| local | 本地开发与测试 | Supabase CLI 本地实例 |
| dev | 联调与预览 | 独立 Supabase 项目，合成数据 |
| staging | 发布前验收 | 独立项目或受控 schema |
| production | 正式用户 | 生产项目；禁止开发直连 |

旧生产项目已有真实用户数据，重建期间不得作为开发库、测试库或迁移演练库。生产切换方案在 W8 单独评审。

## 5. 数据库与权限设计

### 5.1 领域划分

| 领域 | 表（逻辑名） | 说明 |
| --- | --- | --- |
| 身份 | `profiles`、`user_devices` | 用户档案、设备 |
| 内容 | `dictionaries`、`words`、`senses`、`examples`、`word_relations` | 版本化只读辞书 |
| 学习 | `study_plans`、`study_sessions`、`session_items`、`session_settlements`、`learning_events`、`user_progress`、`study_queue`、`user_state` | 计划、会话、结算、事件、进度、队列 |
| 笔记 | `notes`、`note_links` | 笔记与词条关联 |
| 自定义/隐藏 | `custom_words`、`hidden_words` | 用户词与隐藏 |
| 同步 | `sync_changes`、`sync_conflicts` | 变更流、冲突 |
| AI | `ai_conversations`、`ai_messages`、`ai_cards`、`ai_usage` | 通用 AI |
| 房间 | `rooms`、`room_members`、`room_messages`、`room_topics`、`room_memory`、`room_context_snapshots`、`room_ai_configs`、`room_ai_runs`、`room_ai_secrets` | 共学与房间 AI |
| 通知 | `notification_preferences`、`push_subscriptions`、`push_outbox`、`push_deliveries`、`notifications` | 偏好、订阅、投递、站内通知 |

表名为逻辑设计，最终以 W5 迁移评审为准。不得直接复制旧迁移 SQL。

### 5.2 同步信封

用户可同步表统一采用：

```text
id uuid
user_id uuid
payload jsonb
deleted boolean
client_updated_at timestamptz
server_updated_at timestamptz
version integer
server_seq bigint
```

- `server_seq` 由服务端单调分配，作为增量拉取游标。
- 软删除保留墓碑，避免多设备复活。
- 内容表不使用该信封，采用版本化只读数据集。
- 事件类表（`learning_events`、`session_settlements`）以追加为主，避免无意义冲突。

### 5.3 RLS 原则

| 资源 | 读 | 写 |
| --- | --- | --- |
| 用户学习数据 | 本人 | 本人 |
| 笔记/自定义词/隐藏词 | 本人 | 本人 |
| 公开辞书内容 | anon + authenticated | 仅服务端导入 |
| 房间 | 成员；公开房间可发现 | 房主/管理员管理 |
| 房间消息 | 成员 | 成员；不可越权改他人消息 |
| 房间 AI 配置 | 房主/管理员 | 房主/管理员 |
| 房间 AI 密钥引用 | 无客户端权限 | 仅 service_role |
| 通知偏好/订阅 | 本人 | 本人 |
| 推送 outbox/deliveries | 无客户端权限 | 仅服务端 |
| 同步变更/冲突 | 本人 | 仅安全定义函数 |

### 5.4 迁移策略

- 新项目从 `0001_init` 开始，按领域拆分迁移。
- 每条迁移必须可在空库重放；禁止依赖旧项目迁移历史。
- 内容数据通过独立 seed/import 流程，不写入 schema 迁移。
- 迁移评审包含：回滚/前滚策略、锁表风险、RLS 覆盖、索引与查询计划。

### 5.5 删除与保留

- 注销账号触发服务端级联清理；清理任务需可审计。
- 房间消息、AI 运行记录的保留期在 W5/W6 冻结。
- 本地退出登录是否清空本地数据在 W6 冻结；默认不得在未提示的情况下丢失游客数据。

## 6. Local-first 与同步架构

### 6.1 本地数据库

Dexie 数据库 `tapin-local`，包含：

- 业务实体表（与可同步表对应）
- `outbox`：待推送变更
- `sync_meta`：游标、设备 ID、最后同步时间
- `conflicts`：本地冲突副本（诊断用）
- `content_cache`：内容版本元数据（语料本体放 CacheStorage）

### 6.2 写路径

1. 业务写入与 outbox 写入在同一 Dexie 事务中完成。
2. 每条 outbox 记录包含：实体、操作、payload、客户端时间、幂等键、重试次数。
3. UI 通过 liveQuery 立即反映本地写入。
4. 同步成功后按幂等键删除 outbox；失败保留并退避重试。

### 6.3 推送与拉取

- 推送：批量 ≤ 50 条，按创建顺序；服务端逐条校验版本与权限。
- 拉取：`server_seq > cursor`，按序应用；遇到墓碑则删除本地记录。
- 游标只在事务内推进，避免跳号导致丢数据。
- 多标签页使用 BroadcastChannel 选主，避免重复同步。
- 网络恢复、窗口聚焦、定时器触发同步；指数退避。

### 6.4 冲突策略

已确认：冲突进入冲突表，采用 `server_wins`。

| 数据类型 | 冲突处理 | 说明 |
| --- | --- | --- |
| 学习进度/状态 | 服务端为准，保留本地副本 | 进度冲突不得静默丢失 |
| 笔记/自定义词 | 服务端为准，记录冲突 | 可后续提供恢复入口 |
| 追加型事件 | 不去重覆盖，按幂等键去重 | 事件不可改写 |
| 删除 | 墓碑优先 | 防止多设备复活 |

### 6.5 游客升级

1. 游客本地数据带 `user_id = guest_id`。
2. 升级后获得正式用户 ID。
3. 本地事务重绑 `user_id` 并批量入 outbox。
4. 服务端按幂等键接收；重复推送不产生重复记录。
5. 升级失败时保留游客数据，不得清库。

### 6.6 同步可观测性

- `/status` 展示：待推送数量、最后同步时间、冲突数量、内容版本。
- 同步错误分类：网络、认证、权限、版本冲突、服务端错误。
- 不记录完整 payload 到日志。

## 7. AI / CHAT 安全架构

### 7.1 威胁模型

| 威胁 | 场景 | 控制 |
| --- | --- | --- |
| 密钥泄露 | 前端打包或日志包含模型 Key | 仅服务端读取；构建扫描；日志脱敏 |
| 越权访问 | 用户读取他人会话或房间 AI 配置 | JWT + RLS + 资源级校验 |
| Prompt 注入 | 用户内容诱导模型泄露系统提示或越权 | 上下文分隔、内容视为数据、无工具执行 |
| 成本滥用 | 高频调用或超长输入 | 用户/房间/日配额、输入输出上限、限流 |
| SSRF | 用户自定义模型地址 | Provider 与 Base URL 白名单 |
| 重放/重复任务 | 定时器重复触发房间 AI | 幂等键 + 租约 + 去重窗口 |
| 数据外泄 | 房间记忆包含其他房间内容 | 按房间 ID 隔离；查询强制 membership |
| 日志泄露 | 错误日志记录完整上下文 | 结构化日志，仅记录哈希/长度/错误码 |

### 7.2 通用 AI 链路

```text
Browser
  → 同源 /api/ai/chat (BFF)
  → 校验会话、CSRF、配额
  → Supabase Edge Function `ai-chat`
  → 校验 JWT、读取用户配额
  → 组装 system + 用户内容（分隔与转义）
  → Provider（服务端 Key）
  → 流式返回 / 落库
```

- 浏览器不接触 Provider Key、Base URL、系统提示。
- 系统提示与用户内容使用明确分隔符；用户内容不得拼接为指令。
- 不提供模型工具调用、文件访问、任意 URL 抓取。
- 流式中断由客户端 AbortController 与服务端超时共同处理。

### 7.3 房间 AI

- 配置：房主/管理员可设置 Provider、模型、触发模式、配额；密钥写入 Vault，表内仅存 `vault_secret_id`。
- 调度：`room-ai-worker` 扫描任务，使用租约（建议 90s）与重试上限（建议 3 次）；参数在 W6 冻结。
- 幂等：`room_id + trigger_event_id + config_version` 作为幂等键。
- 上下文：房间消息、话题、摘要、记忆、快照按房间隔离；不得跨房间检索。
- 输出：写入 `room_messages`，并记录 `room_ai_runs` 状态与用量。
- 失败：状态置为 failed，记录错误码，不重复计费；前端展示可重试状态。

### 7.4 配额与成本

- 按用户、房间、日维度限额。
- 超限返回明确错误码，不排队无限重试。
- 用量表记录 token/请求数，不记录密钥。
- 成本告警阈值在 W6 冻结。

## 8. Android 原生通知架构

### 8.1 壳与桥

- Capacitor Android 壳承载打包后的 Web 资源（或受控 HTTPS 远程资源，W7 冻结）。
- 原生插件：
  - `TapinNotification`：权限、频道、调度、取消、查询、点击事件
  - `TapinSpeech`：原生 TTS
  - `TapinApp`：版本、网络、生命周期（按需）
- JS Bridge 采用白名单方法；参数校验；不暴露文件系统与任意 Intent。

### 8.2 通知调度

```text
Web 设置页
  → TapinNotification.configure(preferences)
  → 原生保存配置
  → WorkManager / AlarmManager 计算下一次发送
  → NotificationManager 展示
  → 用户点击
  → PendingIntent → MainActivity → 深链
  → Web 路由进入快速作答
```

要求：

- Android 13+ 请求 `POST_NOTIFICATIONS`；拒绝后引导至系统设置。
- 精确闹钟权限按目标 Android 版本处理；不可用时降级为 WorkManager 窗口。
- 监听开机、时区变化、应用更新，重新调度。
- 频道：学习提醒、每周汇总、房间事件；用户可分别关闭。
- 单日上限、勿扰时段、连续忽略降频由偏好与原生调度共同保证。
- 通知作答只记录事件，不改变正式掌握度。

### 8.3 远程推送边界

FCM 远程推送未被确认，默认不实现。若 W7 决定引入，需要新增：

- FCM 项目与凭据
- 设备 token 表与失效清理
- 服务端 `push_outbox` 的 Android 通道
- 国内厂商通道适配评估

在上述决策完成前，Android 仅使用本地调度通知。

## 9. PC Web Push 架构

### 9.1 组件

- VAPID 公钥/私钥：Edge Secrets；私钥不入库、不入前端。
- Service Worker：`push`、`notificationclick`、`pushsubscriptionchange`。
- 订阅表：endpoint、p256dh、auth、user_id、device_id、created_at、last_seen_at、disabled_at。
- 服务端：`notification_preferences`、`push_outbox`、`push_deliveries`。
- 定时：`push-tick` 每分钟扫描。

### 9.2 订阅生命周期

1. 用户在设置页主动开启通知。
2. 请求浏览器权限；仅在用户手势后调用。
3. 订阅成功后将 endpoint 与密钥上传；单用户最多 5 台设备。
4. 重复 endpoint 去重；旧设备可撤销。
5. 投递返回 404/410 时禁用订阅并清理。
6. 用户关闭通知时取消订阅并标记禁用。

### 9.3 投递策略

- 每日打卡提醒：默认 20:00（本地时区）。
- 每周汇总：周日 20:00。
- 勿扰时段：不投递；顺延或丢弃由 W7 冻结。
- 频控：单日上限、连续忽略降频/暂停。
- 去重：`user_id + notification_type + local_date` 唯一。
- 重试：指数退避，超过上限进入 failed。
- 通知 payload 只包含类型、ID、路由，不包含敏感内容。

### 9.4 浏览器范围

PC 端优先 Chrome / Edge；Firefox、Safari 的支持范围在 W0 冻结。Web Push 必须 HTTPS，且 Service Worker 作用域与站点同源。

## 10. UI 设计系统与动效规范

### 10.1 Token 单一来源

- `src/styles` 提供 `tokens.css`，`src/motion` 提供 TypeScript Token 镜像。
- 页面与组件只允许引用语义 Token。
- 禁止组件私有色值、魔法间距、私有阴影。
- 深色主题通过 Token 覆盖，不复制组件样式。

### 10.2 色彩（来自 Token v5）

| 类别 | Token | 值 |
| --- | --- | --- |
| 纸面 | `--t-paper` | `#f5f5f5` |
| 表面 | `--t-surface` | `#ffffff` |
| 主墨色 | `--t-ink` | `#333333` |
| 次墨色 | `--t-ink-2` | `#666666` |
| 弱墨色 | `--t-ink-5` | `#999999` |
| 品牌黄 | `--t-brand` | `#ffeb3b` |
| 品牌亮黄 | `--t-brand-bright` | `#ffe600` |
| 品牌琥珀 | `--t-brand-amber` | `#f8a900` |
| 正确 | `--t-correct` | `#1f9d5c` |
| 错误 | `--t-wrong` | `#cf3f3f` |
| 计划 | `--t-plan` | `#a8feff` |
| 笔记 | `--t-notes` | `#ffeb3b` |
| 复习 | `--t-review` | `#e380ff` |

完整色板以 Token 文件为准，包括练习选项、评级、彩带、语义浅色底。

### 10.3 字体与字阶

- 中文：Microsoft YaHei / PingFang SC / HarmonyOS Sans SC / Source Han Sans SC
- 日文：Source Han Sans / Noto Sans JP / Yu Gothic
- 英文：Segoe UI / SF Pro Text / Inter
- 数字：Segoe UI / SF Pro Display / DIN Alternate

字阶：144 / 60 / 48 / 36 / 28 / 24 / 20 / 18 / 16 / 14 / 12 / 10 px。行高与字重按 Token 文件执行。

### 10.4 间距、圆角、阴影

- 间距基准 4px：4 / 8 / 12 / 16 / 20 / 24 / 32 / 40 / 48 / 64 / 80。
- 圆角：2 / 5 / 8 / 12 / 16 / 999px。
- 阴影：surface / card / elevated / float / modal 五级。
- 旧审计中的“0–5px 圆角”与 Token v5 的 8–16px 存在冲突，W1 以 Sketch/Token 权威版本裁定并记录 ADR。

### 10.5 布局

- 设计基准：1920×1080；导航收起 120px、展开 210px；辞书浮层 900px；AI/CHAT 1087×714。
- Android 基准：390×844；不得横向溢出。
- 断点、最小宽度、栅格与移动 Dock 规则在 W1 冻结。
- 导航展开/收起使用可中断 Spring，宽度、文字、图标同一时序。

### 10.6 动效 Token

| Token | 值 |
| --- | --- |
| press | 90ms |
| hover | 240ms |
| nav | 380ms |
| component | 360ms |
| page | 560ms |
| micro | 160ms |
| ease-out | `cubic-bezier(0.22, 0.61, 0.36, 1)` |
| ease-in | `cubic-bezier(0.55, 0.06, 0.68, 0.19)` |
| ease-pop | `cubic-bezier(0.16, 1.12, 0.36, 1)` |
| ease-emph | `cubic-bezier(0.2, 0.9, 0.1, 1)` |

场景时序：

- 学习：题间 340ms、反馈 320ms、连击 380ms。
- 释义：答题后至少 260ms、退出 190ms、进入 320ms。
- 辞书：分段 420ms、阶段间隔 60ms、结果逐项 30ms。
- 品牌开屏：2–3 秒。
- 页面转场：只做透明度 + 8px 位移，450–700ms。

必须支持 `prefers-reduced-motion`，关闭非必要位移与弹簧。

### 10.7 组件清单

AppFrame、Nav、Page、PageHeader、Card、Section、Grid、Button、IconButton、Input、Textarea、Select、Checkbox、Radio、Tabs、Tag、List、Dialog、Drawer、Toast、Progress、Skeleton、EmptyState、ErrorState、Stat、Heatmap、WordCard、QuestionCard、RatingBar。

### 10.8 可访问性

- 键盘可达；焦点可见；Dialog 焦点锁定。
- 文本对比度满足 WCAG AA（正文）。
- 图标按钮必须有可读名称。
- 动效可关闭；不依赖颜色单独传达正确/错误。

## 11. 测试架构

| 层级 | 工具 | 范围 | 门槛 |
| --- | --- | --- | --- |
| 类型 | `tsc --noEmit` | 全仓 | 0 error |
| Lint | ESLint | 全仓 | 0 error |
| 单元 | Vitest | engine、sync、utils、validators | 核心分支覆盖 |
| 组件 | Testing Library | UI 原语与关键组件 | 关键交互 |
| 数据库 | Supabase CLI + pgTAP | 迁移重放、RLS 矩阵 | 未授权访问全部拒绝 |
| 契约 | Vitest + 本地 Supabase | 仓储/RPC/Edge Functions | 契约稳定 |
| E2E | Playwright | 登录、学习、复习、辞书、笔记、同步、房间 | 主流程通过 |
| Android | adb / UIAutomator / 真机 | 通知、权限、深链、TTS | 设备矩阵通过 |
| 视觉 | Playwright 截图 | Token、主题、响应式 | 无未审差异 |
| 安全 | 静态扫描 + 手工用例 | 密钥、RLS、AI 注入 | 无高危 |
| 性能 | Lighthouse / bundle 分析 | 首屏、语料加载 | 达 W0 预算 |

测试数据全部为合成数据；禁止把生产用户数据复制到测试环境。

## 12. 部署与发布

### 12.1 Web

- TRAE 预览站验证后发布生产。
- 构建产物版本化；保留上一版本用于回滚。
- 环境变量只允许 publishable key；服务端密钥由 Supabase Secrets/Vault 管理。

### 12.2 Supabase

- 迁移通过 CLI 应用；生产变更需评审与备份。
- Edge Functions 版本化部署；密钥通过 Secrets 设置。
- 禁止在生产执行 `db reset`、全量 seed 或破坏性脚本。

### 12.3 Android

- 签名密钥由用户保管，不进入仓库。
- 构建 AAB/APK；分发渠道在 W7/W8 决定。
- 版本号与 Web 构建版本可追踪。

### 12.4 回滚

- Web：回退到上一构建产物。
- 数据库：优先前滚修复；破坏性迁移必须提供回滚脚本与演练记录。
- Edge Functions：保留上一版本，可快速回部署。
- 备份：任务级与阶段级标签均不可移动；每个任务推送后独立克隆验证；恢复演练在 W8 完成。

## 13. 关键风险与依赖

| 编号 | 风险/依赖 | 影响 | 缓解 | 阶段 |
| --- | --- | --- | --- | --- |
| A1 | `/api` 代理承载未定 | AI 无法上线 | W0 选定方案并做最小验证 | W0/W6 |
| A2 | 生产 Supabase 与开发环境未隔离 | 污染真实数据 | 新建 dev 项目；生产只读对比 | W0/W5 |
| A3 | 语料版权与来源缺失 | 辞书无法交付 | 用户提供授权与数据集 | W0/W2/W5 |
| A4 | 学习算法参数未冻结 | 引擎行为不可验收 | W0 逐项签字，契约测试固化 | W0/W3 |
| A5 | 设计源文件/断点/字体未确认 | UI 偏差 | W0 确认 Sketch 权威版本 | W0/W1 |
| A6 | Android 签名/分发/FCM 未定 | 无法发布 | W7 前完成发布方案 | W7 |
| A7 | 备份仓公开且真实推送未验证 | 源码暴露/备份失败 | 改私有并确认；首任务推送即验证；失败即停 | W0 |
| A15 | 任务级保存被跳过或只做本地提交 | 沙盒重置丢失单任务成果 | 每任务九步保存卡；阶段门禁核对标签清单 | 全程 |
| A8 | 旧代码污染 | 重建失真 | 新目录、新迁移、代码审查禁止复制旧实现 | 全程 |
| A9 | 同步冲突复杂 | 数据丢失 | 冲突矩阵测试、服务端权威、演练 | W6 |
| A10 | AI 成本与滥用 | 费用失控 | 配额、限流、告警、Provider 白名单 | W6 |
| A11 | Web Push 浏览器差异 | 通知不可达 | W0 冻结矩阵；降级站内通知 | W7 |
| A12 | Android 后台限制 | 通知不准时 | WorkManager 降级、厂商适配测试 | W7 |
| A13 | 19MB 语料首载 | 体验差 | 分片、懒加载、版本缓存 | W2 |
| A14 | 生产切换与旧数据策略未定 | 交付阻塞 | W8 前单独评审迁移/切换 | W8 |

## 14. W0 需要形成的 ADR

1. ADR-001：单包项目结构与包管理器（npm + 根目录 `package.json`，不采用 workspaces；已裁定）。
2. ADR-002：前端栈与路由（React + Vite + TS）。
3. ADR-003：设计 Token 单一来源与主题机制。
4. ADR-004：本地数据库与同步信封。
5. ADR-005：Supabase 环境划分与迁移策略。
6. ADR-006：同源 `/api` 代理承载方式。
7. ADR-007：AI Provider 与密钥管理。
8. ADR-008：Android 壳、通知与 TTS 桥。
9. ADR-009：PC Web Push 与浏览器矩阵。
10. ADR-010：测试栈与 CI 门槛。
11. ADR-011：阶段备份、标签与发布物规范。
12. ADR-012：生产切换与旧数据策略（W8 前完成）。

# TAPIN｜AI 协作学习中心与知识体系升级：现状审计、架构设计与实施方案

- 日期：2026-11-23
- 范围：apps/web（React 18 + TS + Dexie）、packages/core（共享领域层）、apps/android（Capacitor 壳 + 原生通知）、新增 apps/server（实时协作与 AI 代理）
- 结论先行：**当前项目没有任何后端与实时通信能力，AI 也因缺少同源 `/api` 代理而处于不可用状态**。要做「真实可用的多人实时 AI 协作室 + 可调用内部知识库的 AI 对话」，必须先补一个同仓库的轻量服务端；否则只能做本地单机模拟，违反本次「不得以前端模拟代替真实功能」的硬性要求。

---

## 1. 现有功能与代码结构分析

### 1.1 仓库与分层

```
temp_20261119_02/
├─ apps/web/            React 18 + TS + Vite + Dexie + vitest（唯一 UI 实现）
├─ apps/android/        Capacitor 壳（webDir=apps/web/dist）+ Kotlin 原生通知
├─ packages/core/       纯领域层：ai / kb / srs / review / schedule / scoring / settle / notification
├─ data/                静态语料（corpus-ja.js / words-ja.js / corpus-en.js / grammar-ja.js / sent-zh.js）
├─ engine/dict-*.js     辞书引擎（运行时核心，由 legacy bridge 加载）
├─ docs/                规范、页面 SPEC、ADR
└─ AGENTS.md            项目最高规范
```

Web 分层严格：`presentation`（页面/组件）→ `application/contracts`（服务接口）→ `infrastructure/local|online|native|ai`（实现）→ `packages/core`（领域规则）。页面不得直接 import Dexie 或 infrastructure。

关键约定（AGENTS.md / ADR-0004）：
- 本地优先，云端同步为补充，不得成为学习强依赖。
- AI 不是词典/学习/复习的必要依赖；AI 解析必须与真实句子、词语、语法相关。
- 禁止静态页面、假按钮、模拟数据冒充真实功能。
- 每阶段实际运行与交互测试，Web 与 Android 分别验收。
- 底部导航固定五项，不因新功能随意增加。

### 1.2 数据层现状（Dexie v4）

数据库 `tapin.db`，版本 4，表：`progress`、`sessions`、`settlements`、`events`、`customWords`、`kbWords`、`state`、`meta`、`kbMaterials`、`kbItems`、`kbQuestions`、`kbTasks`、`kbSynState`、`sync_outbox`、`sync_cursor`、`dictRemoteCache`、`dictCandidates`、`dictProviderState`。

- 计划保存在 `state.plans`（`Record<'ja'|'en', PlanSettings>`），无每日任务实体；`dailyNew + dailyReview` 为目标，完成数由当日正式 `events` 聚合。
- 复习队列**即时计算不落库**：`due / new / weak / wrong / starred` 五种模式；掌握度由 `applyAnswer` 写 `progress`。
- 学习会话唯一入口是 `review.start`，结算写 `sessions/settlements`；事件 `source` 白名单为 `app_review / extra_challenge / ai_training / notification`。
- 词库静态资源在 `data/*.js`：日语 23,145 条、英语 9,536 条；日语例句覆盖约 64%，中文例句由 `sent-zh.js` 补；语法库 `grammar-ja.js`。
- 辞书检索真实可用：`WF.Dict.search/suggest/entry`，支持拼写、假名、罗马音、别名、前缀、模糊纠错，返回 `score/confidence/matched/reasons/tier/channel`。
- **缺口**：没有中文释义全文倒排索引；知识库表默认空（仅结构和来源注册）；没有笔记、对话、房间相关任何表。

### 1.3 AI 现状（硬事实）

- `infrastructure/ai/provider.ts` 只有 `explain()`：单轮、结构化句子解析，非通用对话，无 messages 数组、无流式、无工具调用。
- `contracts/ai.ts` 只有 `status/explain/health`；`AiTrainingPage` 明确只使用本地语料，不调用 LLM。
- 设置默认 `ai.endpoint=''`、`enabled=false`、`provider='none'`；`normalizeAiEndpoint` 强制同源 `/api/`。
- 仓库内**没有** `/api` 服务端、没有 express/fastify/koa/hono/ws 依赖、没有 vite proxy、Android 无 HTTP/WS 服务。
- ⇒ 结论：AI 目前处于「未配置、不可用」状态。新增 AI 对话必须同时交付服务端代理，否则就是假功能。

### 1.4 页面与导航现状

- 底部五项：首页 `/home`、词书 `/dictionary`、学习 `/study`（强调）、AI 训练 `/ai`、我的 `/profile`。
- 首页区块：品牌栏 → 分数 → 主行动 → 进度 → 计划/复习双卡（`.hm-duo`）→ 通知微学习入口 → 最近学习 → 页脚。
- `/ai` 是本地语料「选择 + 解析」刷题页（`AiTrainingPage`），有完整答题骨架（`quiz-screen`、选项、反馈、解析、TTS）。
- 我的页只有计划、统计、设置等入口，无笔记入口；`/stats` 归 `profile` 且 `nav:false`。
- 设计系统：`--t-*` token（字体/间距/色/时长），`t-` / `hm-` / `notif-` 等前缀；UI 原语 `Button/Card/ListRow/ChipGroup/PageHead/EmptyState/Sheet`。

### 1.5 平台差异

- Android 端 **UI 完全复用 Web 构建产物**（Capacitor，本地 `https://localhost`），原生只负责通知（答题通知、Live Update、提醒）。
- 因此新功能 UI 只需实现一次，但网络请求受 `https://localhost` 源与 CORS 限制；APK 若要接协作服务，必须允许跨源并配置服务地址。
- WebView 后台会被 OEM 冻结，房间消息的「后台即时提醒」不具备长期可靠性；这是平台限制，不能靠前端伪造。

---

## 2. 新旧模块映射关系

| 现有模块/能力 | 本次处理 | 新位置/新形态 | 是否删除 |
|---|---|---|---|
| `/ai` AI 情景训练页 | 保留能力，迁为 AI 学习中心内的「刷题」 | `/ai/training`（原组件不动） | 否 |
| AI 学习中心 | 新增 | `/ai` 中心页：对话 / 刷题 / 协作室 | — |
| `services.ai.explain` | 保留 | 继续用于句子解析 | 否 |
| AI 通用对话 | 新增 | `services.aiChat` + `/ai/chat` | — |
| 辞书检索 `WF.Dict` | 复用 | AI 工具 `dict.search/entry` + 模糊查词候选 | 否 |
| 静态语料/例句/语法 | 复用 | AI 工具 `corpus.*` / `grammar.*`；服务端同源加载 | 否 |
| 知识库 `kbItems/kbQuestions` | 复用 | AI 工具 `kb.search`；笔记可保存 KB 条目 | 否 |
| 学习记录/错题/掌握度 | 复用 | AI 工具 `progress.summary`（仅个人对话）；笔记联动 | 否 |
| 通知微学习（首页入口） | 归入「微学习」折叠模块 | 首页可展开区 + 通知中心入口 | 否 |
| 首页计划/复习双卡 | 升级为三入口 | `.hm-trio`：计划 / 复习 / 笔记 | 否 |
| 首页统计/成就 | 归入可展开模块 | 折叠区：统计 / 微学习 / 成就 | 否 |
| 我的页 | 增加笔记入口 | `/notes` 亦可从首页进入 | 否 |
| 通知答题系统 / Live Update | 完全不动 | 保持现状 | 否 |
| `sync` 服务（LOCAL_ONLY） | 不依赖 | 房间数据走实时服务；笔记本地优先 | 否 |
| 无 | 新增个人笔记 | Dexie `notes/noteLinks` + `/notes` | — |
| 无 | 新增协作房间 | `apps/server` + Dexie 镜像 + `/ai/rooms` | — |

---

## 3. 总体架构

```
┌──────────────────────────── Web / APK(WebView) ────────────────────────────┐
│ presentation: /ai(中心) /ai/chat /ai/training /ai/rooms /notes /home        │
│ application/contracts: aiChat · notes · rooms · knowledgeSearch            │
│ infrastructure/local: notes.ts · knowledge-search.ts · ai-chat.ts          │
│ infrastructure/online: rooms-client.ts (WS + REST)                         │
│ Dexie v5: aiConversations · aiMessages · aiCards · notes · noteLinks       │
│           rooms · roomMembers · roomMessages · aiQueue · studyQueue        │
└───────────────┬───────────────────────────────────────────┬────────────────┘
                │ HTTPS /api (同源或配置 BASE)                │ WSS /ws/room/:id
┌───────────────▼───────────────────────────────────────────▼────────────────┐
│ apps/server (Node 20 + Fastify + ws + better-sqlite3)                      │
│ auth(guest) · ai proxy(SSE) · tool runner(知识库) · rooms REST · WS 网关   │
│ AI 队列(每房间单并发) · 消息 seq 权威 · 密码哈希 · 限流 · 审计              │
│ 知识索引：加载 data/*.js（与 Web 同源静态数据，只读）                       │
│ SQLite: users · rooms · room_members · room_messages · room_ai_jobs        │
│         room_invites · room_ai_context                                     │
└────────────────────────────────────────────────────────────────────────────┘
```

架构原则：
1. **本地优先不变**：笔记、学习、复习、词库仍全部本地；断网仍可学习。
2. **公共与会话数据在服务端**：房间、成员、消息、AI 上下文以服务端为准；客户端只做镜像与断线补拉。
3. **AI 不取代检索**：模型只做理解、重排、解释；候选词必须来自真实词库，卡片中的词条必须能落到 `entryId`。
4. **单一真相**：房间消息 `seq` 由服务端分配；客户端重连用 `lastSeq` 补齐，杜绝乱序。
5. **不破坏既有通知链路**：Android 原生通知与答题系统零改动。

---

## 4. 数据模型设计

### 4.1 客户端 Dexie v5（只新增表，不改历史行）

```ts
// 个人 AI 会话（普通对话；房间会话用 roomMessages 镜像）
aiConversations: '&id, kind, roomId, updatedAt, [kind+updatedAt]'
// kind: 'chat' | 'training' | 'room'
aiMessages: '&id, conversationId, [conversationId+createdAt], clientId, status, createdAt'
// role: 'user'|'assistant'|'system'|'tool'; status: 'pending'|'streaming'|'done'|'failed'
aiCards: '&id, messageId, conversationId, type, createdAt'
// type: 'word'|'grammar'|'example'|'question'|'summary'
notes: '&id, type, lang, sourceType, updatedAt, createdAt, *tags, pinned'
// sourceType: 'manual'|'chat'|'room'|'dictionary'|'kb'|'quiz'
noteLinks: '&id, noteId, kind, refId, [kind+refId]'
// kind: 'word'|'kbItem'|'grammar'|'question'
rooms: '&id, ownerId, joinedAt, closedAt'              // 本地缓存的房间摘要
roomMembers: '[roomId+memberId], roomId, memberId, role'
roomMessages: '&id, roomId, [roomId+seq], clientId, createdAt'  // 服务端消息镜像
aiQueue: '&id, conversationId, status, createdAt'      // 个人对话请求去重/重试
studyQueue: '&id, wordId, lang, addedAt, dueAt, source, [lang+dueAt]'
lexIndex: '&key, lang, version, builtAt'                // 中文释义倒排索引缓存
```

字段要点：

```ts
interface NoteRecord {
  id: string; title: string; content: string;      // 纯文本/Markdown 子集
  type: 'word'|'grammar'|'sentence'|'question'|'summary'|'free';
  lang: string; tags: string[]; pinned: boolean; archived: boolean;
  sourceType: 'manual'|'chat'|'room'|'dictionary'|'kb'|'quiz';
  sourceRef?: { conversationId?: string; messageId?: string; cardId?: string;
                roomId?: string; wordId?: string; kbItemId?: string; questionId?: string };
  createdAt: number; updatedAt: number;
}
interface AiCardRecord {
  id: string; messageId: string; conversationId: string;
  type: 'word'|'grammar'|'example'|'question'|'summary';
  payload: Record<string, unknown>;      // 卡片结构，含 entryId（真实词库引用）
  entryId?: string; savedNoteId?: string; createdAt: number;
}
interface StudyQueueRecord {
  id: string; wordId: string; lang: string; source: 'note'|'ai'|'kb'|'manual';
  refId?: string; addedAt: number; dueAt: number;
}
```

升级策略：`this.version(5).stores({ ...v4 全表原样, ...新增表 })`，**纯增量**；补 `v5` 升级测试（已有 `upgrade-v3/v4.test.ts` 范式），确保旧 `progress/sessions/state` 不丢。

### 4.2 服务端 SQLite（`apps/server/data/tapin.db`）

```sql
users(id TEXT PK, local_id TEXT, display_name TEXT, created_at INT, last_seen_at INT);
rooms(id TEXT PK, name TEXT, owner_id TEXT, password_hash TEXT, created_at INT,
      closed_at INT, max_members INT DEFAULT 50);
room_members(room_id TEXT, user_id TEXT, role TEXT, joined_at INT, last_read_seq INT,
             PRIMARY KEY(room_id, user_id));           -- role: 'owner'|'member'
room_messages(id TEXT PK, room_id TEXT, seq INT, author_id TEXT, role TEXT,
              content TEXT, cards_json TEXT, client_id TEXT, reply_to TEXT,
              created_at INT, deleted_at INT,
              UNIQUE(room_id, seq), UNIQUE(room_id, client_id));
room_ai_jobs(id TEXT PK, room_id TEXT, requested_by TEXT, prompt TEXT,
             status TEXT, error TEXT, created_at INT, started_at INT, finished_at INT,
             UNIQUE(room_id, client_id));              -- status: queued|running|done|failed|cancelled
room_invites(token TEXT PK, room_id TEXT, created_by TEXT, expires_at INT,
             max_uses INT, uses INT);
room_ai_context(room_id TEXT PK, summary TEXT, last_seq INT, updated_at INT);
```

关系：`rooms 1—N room_members`、`rooms 1—N room_messages`、`rooms 1—N room_ai_jobs`、`users 1—N room_messages`。个人笔记**不进入服务端**，从结构上保证隔离。

### 4.3 关联链路（真实外键语义）

```
AI 消息 → aiCards(messageId) → Note(sourceRef.messageId/cardId)
房间消息(roomMessages.id/seq) → Note(sourceRef.roomId+messageId)   // 成员各自保存副本
Note → noteLinks(kind='word', refId=wordId) → /word/:wordId（辞书）
Note → noteLinks(kind='kbItem') → /kb/:itemId
Note → studyQueue(wordId) → 复习 'queue' 模式 / 计划额外任务
```

---

## 5. API 与实时通信方案

### 5.1 身份与会话

- `POST /api/auth/guest {localId, displayName}` → `{userId, token, displayName}`。
- 复用现有本地身份 `tapin.account.v1`（localId）与 `settings.profile.name`；服务端签发 HMAC token（长期有效、可撤销），Web/APK 都存 `localStorage`。
- 不做假登录；账号体系仍未启用时，以「访客身份 + 昵称」参与协作，界面明确标注。

### 5.2 AI 对话（个人）

`POST /api/ai/chat`（SSE 流式；`fetch` + `ReadableStream`）：

```jsonc
// 请求
{
  "conversationId": "c-...",
  "requestId": "uuid",          // 幂等
  "lang": "ja",
  "messages": [{"role":"user","content":"..."}],
  "context": { "level": "N3", "weakWords": ["..."], "recentTags": ["..."] },
  "attachments": [{"kind":"note","id":"n-..."}]
}
// 事件
{"type":"delta","text":"..."}
{"type":"tool","name":"dict.search","args":{...}}
{"type":"card","card":{"type":"word","payload":{...}}}
{"type":"done","usage":{...},"requestId":"uuid"}
{"type":"error","code":"AI_TIMEOUT","message":"..."}
```

- 工具集（服务端执行，数据来自同源静态库 + 本房间上下文）：`dict.search`、`dict.entry`、`gloss.search`、`grammar.lookup`、`corpus.examples`、`kb.search`、`progress.summary`（仅个人）。
- 个人对话的检索也可在客户端先做（本地词库），把候选传给服务端；两条路径统一输出 `entryId`，避免模型编造。
- 错误码沿用 `AI_NOT_CONFIGURED / AI_TIMEOUT / AI_RATE_LIMITED / AI_UPSTREAM_ERROR / AI_BAD_RESPONSE`，前端不得伪造成功。

### 5.3 房间 REST

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/rooms` | 创建（名称、密码可选）→ 房主 |
| POST | `/api/rooms/:id/join` | 房间号 + 密码加入 |
| POST | `/api/rooms/join-invite` | 邀请 token 加入 |
| GET | `/api/rooms/:id` | 房间信息 + 成员 + `lastSeq` |
| GET | `/api/rooms/:id/messages?since=seq&limit=100` | 历史/补拉（分页） |
| POST | `/api/rooms/:id/messages` | HTTP 兜底发消息（WS 不可用时） |
| POST | `/api/rooms/:id/invites` | 生成邀请链接（房主） |
| POST | `/api/rooms/:id/leave` / `/close` | 退出 / 关闭（房主） |
| PATCH | `/api/rooms/:id` | 改名 / 改密码 / 踢人（房主） |
| DELETE | `/api/rooms/:id/messages/:mid` | 房主删任意；成员仅删自己 |

### 5.4 WebSocket 协议 `wss://<host>/ws/room/:id?token=...`

客户端 → 服务端：
```jsonc
{"type":"hello","lastSeq":128}
{"type":"message.send","clientId":"uuid","text":"..."}       // 服务端分配 seq
{"type":"ai.request","clientId":"uuid","prompt":"..."}
{"type":"typing","on":true}
{"type":"resync","since":128}
{"type":"ping"}
```
服务端 → 客户端：
```jsonc
{"type":"hello.ok","room":{...},"members":[...],"lastSeq":128}
{"type":"message.new","message":{"id":"m-","seq":129,"authorId":"u-","role":"user",
  "content":"...","clientId":"uuid","createdAt":...}}
{"type":"message.deleted","id":"m-"}
{"type":"ai.queued","jobId":"j-","position":2}
{"type":"ai.started","jobId":"j-"}
{"type":"ai.delta","jobId":"j-","text":"..."}
{"type":"ai.done","jobId":"j-","message":{...},"cards":[...]}
{"type":"ai.error","jobId":"j-","code":"AI_TIMEOUT","message":"..."}
{"type":"room.closed","by":"u-..."}
{"type":"member.joined"|"member.left"|"member.updated","member":{...}}
```

一致性保证：
- 服务端为每条消息分配单调 `seq`，客户端按 `seq` 排序；`clientId` 唯一索引用于去重（重发不产生重复消息）。
- 断线自动重连（指数退避 1s→30s），重连发送 `lastSeq` 补拉；补拉完成前不渲染「已是最新」。
- 重连期间本地待发消息进入 `outbox`（内存+`aiQueue`），确认后清除。
- AI 请求幂等键 `clientId`；同一房间**单 AI 作业并发**，FIFO 排队，队列长度上限（如 10），超限直接返回 `AI_QUEUE_FULL`。
- AI 上下文 = 滚动摘要 + 最近 N 条消息（默认 30 条，按 token 预算裁剪），摘要每 20 条由服务端后台更新；保证「理解整个房间历史」而非最后一句话。

### 5.5 智能模糊查词（真实检索）

1. 新增 `knowledgeSearch` 服务（客户端）：
   - `resolve(description, {lang, constraints})` → `Candidate[]`
   - `gloss(text, lang, limit)`、`entry(entryId)`、`grammar(text, lang)`
2. 构建中文释义倒排索引：扫描 `JA_CORPUS`/`JA_WORDS`/`DICT_EXTRA_WORDS` 的 zh 释义，切分为「汉字/词 + 二元组」，`Map<token, wordIds>`；首次构建放入 Web Worker，结果缓存到 `lexIndex`（含 `version`，语料升级自动重建）。约 3 万条规模，内存与耗时可控。
3. 候选评分：释义词重合（IDF 加权）55% + 读音/罗马音近似（编辑距离）20% + 拼写片段 15% + 语境/级别/词性约束 10%；输出 `reasons` 说明命中原因（如「释义含『维持』」「读音近似 sustain」）。
4. AI 只做两件事：把用户口语描述解析成检索条件；对真实候选重排并解释。**候选必须来自本地检索结果**，模型不得凭空给出词条；无法命中时如实告知并给出可补充的约束建议。
5. 用户补充条件后再次调用同一管线，保留上一轮候选做增量过滤。

### 5.6 AI 知识卡片

- 服务端在 `ai.done` 中返回结构化 `cards`，客户端经 `packages/core` 校验后落 `aiCards`。
- 单词卡必须携带 `entryId`；若只有拼写，客户端调用 `dict.suggest` 解析，解析失败则降级为「未在词库中确认」并保留原文，不生成假词条。
- 卡片类型：单词、语法、例句、题目及解析、讨论总结；支持单条保存、批量保存、整段会话总结保存。

---

## 6. 权限设计

### 6.1 房间角色矩阵

| 操作 | 房主 | 成员 | 非成员 |
|---|---|---|---|
| 查看消息 / 历史 | ✅（关闭后仍可查看保留期） | ✅（关闭后保留期内） | ❌（需邀请或密码） |
| 发消息 / 请求 AI | ✅ | ✅ | ❌ |
| 删除自己的消息 | ✅ | ✅ | — |
| 删除他人消息 | ✅ | ❌ | ❌ |
| 踢人 / 改名 / 改密码 | ✅ | ❌ | ❌ |
| 生成邀请 / 关闭房间 | ✅ | ❌ | ❌ |
| 保存内容到笔记 | ✅（私有副本） | ✅（私有副本） | — |

- 密码使用 scrypt/bcrypt 加盐哈希，永不明文返回；邀请 token 可设有效期与次数。
- 关闭房间：`closed_at` 置位，禁止新消息与 AI 请求；历史保留 30 天（可配置），房主可申请清除。
- 成员退出后不再接收推送，但保留期内仍可通过历史接口读取其可见消息。

### 6.2 个人数据隔离

- 笔记只在本地 Dexie，服务端无笔记表；房间内容保存为**快照副本**并记录 `sourceRef`，不与其他成员共享。
- 个人对话、学习记录、掌握度不上传服务端（`progress.summary` 仅个人对话在服务端工具内即时查询，需显式携带且不落库）。
- 房间 AI 不使用任何成员的个人掌握度，只使用房间共享消息与公开知识库。
- token 只绑定 `userId`，不携带设备隐私；服务端日志不记录消息正文（仅元数据与错误码）。

### 6.3 运营与安全限制

- 消息长度上限 2,000 字，AI prompt 上限 4,000 字；每用户每分钟 10 条消息、5 次 AI 请求；房间上限 50 人。
- 所有输入由 React 转义渲染；服务端对 `cards_json` 做 schema 校验；禁止把 HTML 直接插入 DOM。
- 密钥只存服务端环境变量（`AI_API_KEY`），前端只能看到 `/api` 代理地址。

---

## 7. 首页与导航调整方案

### 7.1 首页

```
品牌栏
分数
主行动（开始学习）
进度
AI 刷题训练入口（原 AI 情景训练，改为上方入口卡）
【第一层级三入口】计划 | 复习 | 笔记     ← 新 .hm-trio，等宽、同等强调
【可展开模块】统计 ▸ / 微学习 ▸ / 成就 ▸  ← 默认收起，aria-expanded
最近学习
页脚
```

- 计划卡：今日目标进度、`/plan`；复习卡：待复习数、`/review`；笔记卡：笔记总数/最近笔记、`/notes`。
- 折叠区：
  - 统计：今日学习量、正确率、连续天数摘要 → `/stats`；
  - 微学习：通知状态 + 前台调度情况 + `/notifications`（取代现有独立通知入口）；
  - 成就：最近解锁 + `/profile`。
- 折叠状态存 `localStorage`（仅 UI 偏好），默认全部收起；不改变任何业务数据。
- 现有 `OverviewPage.test.tsx` 中「通知入口不展开」断言需随新结构更新，并新增三入口与折叠行为断言。

### 7.2 路由与导航

| 路径 | 页面 | nav | navTab | 说明 |
|---|---|---|---|---|
| `/ai` | AI 学习中心 | true | — | 底部导航「AI 训练」保留（标签可改「AI 学习」） |
| `/ai/chat`、`/ai/chat/:id` | 个人 AI 对话 | false | `ai` | 二级页 |
| `/ai/training` | 原 AI 情景训练 | false | `ai` | 原组件迁移 |
| `/ai/rooms`、`/ai/rooms/:id` | 协作室列表/房间 | false | `ai` | 房间页全屏 |
| `/notes`、`/notes/:id` | 笔记列表/详情 | true | `home` | 从首页进入；不在底栏新增项 |

- 不新增底部导航项；`NAV_ITEMS` 保持五项，仅允许把「AI 训练」文案改为「AI 学习」（需确认）。
- 所有新页面登记 `routes.ts` 元数据、`App.tsx` 路由、`ds.css` 新前缀样式与测试。

---

## 8. 开发依赖与实施顺序

### 8.1 新增依赖（服务端）

`fastify`、`@fastify/cors`、`@fastify/websocket`（或 `ws`）、`better-sqlite3`、`zod`、`dotenv`（或 Node 原生环境变量）。服务端测试用 `vitest` + 临时 SQLite 文件；E2E 复用 `@playwright/test`（两个浏览器上下文真实联调）。

Web 端不新增运行时依赖（流式用原生 `fetch`/`ReadableStream`，WS 用原生 `WebSocket`）；如需 Markdown 渲染，优先自研最小子集，避免引入大包。

### 8.2 分阶段实施

**P0｜服务端与身份基座**
- `apps/server` 骨架、健康检查、`/api/auth/guest`、CORS（允许 `https://localhost`、开发端口）、vite dev proxy。
- `/api/ai/chat` SSE 代理 + 错误码 + 限额；知识库只读加载器（`data/*.js`）。
- 验收：`npm run dev` 下 `/api/health` 200；无密钥时返回 `AI_NOT_CONFIGURED` 而非假数据；`apps/web` 构建与 256 项测试不回归。

**P1｜AI 学习中心 + 个人对话 + 模糊查词**
- `/ai` 中心页、`/ai/training` 迁移、`/ai/chat` 聊天页（流式、停止、重试、错误态）。
- `knowledgeSearch` 倒排索引 + `resolve` 管线；AI 工具调用与知识卡片渲染。
- 验收：中文描述 → 真实候选（含释义/音标/词性/例句/理由）；补充条件可收敛；卡片词条可跳 `/word/:id`。

**P2｜笔记模块与联动**
- Dexie v5 增量迁移、`notes` 服务与 `/notes` 页面（创建/编辑/标签/搜索/删除/分类）。
- 从 AI 卡片、房间消息、辞书词条、KB 条目、题目解析保存；单词链接跳辞书。
- 「加入复习」走 `studyQueue` + `review` 新增 `queue` 模式；「加入计划」把队列条目计入计划额外任务，不篡改既有 `dailyNew/dailyReview` 语义。
- 验收：保存后重启仍在；删除笔记不影响任何共享内容；从笔记加入复习后真实出现在复习队列。

**P3｜多人协作室**
- 服务端 rooms/members/messages/invites + WS；AI 队列、上下文摘要、幂等与重连。
- 客户端 `/ai/rooms` 列表、创建/加入（房间号+密码/邀请链接）、房间聊天、成员管理、历史恢复。
- 验收：Playwright 两个上下文同房互见消息；AI 请求排队且只有一次回答；断网重连补齐消息；成员无法删他人消息。

**P4｜首页与入口整合**
- `.hm-trio` 三入口、折叠模块、AI 刷题训练入口卡、我的页笔记入口。
- 更新 `HOME_SPEC.md` 与新增 ADR（首页层级变更）。
- 验收：折叠默认收起、可展开；原统计/微学习/成就/通知中心全部可达；底部导航仍五项。

**P5｜双端验收与交付**
- Web：`npm test`、`npm run build`、Playwright 双人房间 E2E。
- Android：`cap sync` → Gradle 构建 → 真机安装；验证 WebView 内 AI/房间可用（服务地址可达）、原有通知答题与普通通知不受影响。
- 交付：变更文件清单、测试记录、平台限制说明、后续建议。

### 8.3 测试与验证基线

- 现有 45 个测试文件 / 256 项必须全绿；新增单测覆盖：Dexie v5 迁移、notes repository、knowledgeSearch 评分、卡片校验、房间客户端状态机、服务端权限矩阵与 AI 队列。
- 每个阶段结束执行：`npm test`、`npm run build`；P3 起增加双上下文 E2E；P5 增加真机验收截图。

---

## 9. 风险与兼容性

| 风险 | 影响 | 应对 |
|---|---|---|
| **当前无后端、AI 无代理** | 协作与 AI 对话无法真实运行 | P0 必做；无密钥时明确失败态，不伪造 |
| APK 以 `https://localhost` 加载本地包 | 请求远端服务受 CORS/网络限制 | 服务端 CORS 白名单 + 可配置 `API_BASE`；真机联调用同一网络或部署域名 |
| WebView 后台被冻结 | 房间消息后台提醒不可靠 | 仅承诺前台/短时后台即时提醒；长期后台推送标注为平台限制，后续可评估 FCM |
| Dexie v5 升级 | 旧数据丢失风险 | 纯增量 stores + 迁移测试；升级失败保留旧库并提示导出 |
| `state.plans` 整体读改写 | 并发保存丢字段 | 计划写入串行化；笔记加入计划只写独立 `studyQueue`，不直接改 plans |
| 复习队列仅支持 5 种模式 | 笔记无法按 wordId 入队 | 新增 `queue` 模式（可选参数，默认不影响现有调用） |
| 服务端加载静态语料 | 双份解析、版本漂移 | 服务端只读同一 `data/*.js`，版本号写入健康检查；升级语料同步重建 |
| AI 上下文过长/成本 | 延迟与费用 | 最近 30 条 + 滚动摘要 + token 预算；房间单并发 |
| 现有测试与 Services 契约变更 | 大面积编译失败 | 新增服务独立注入；`Services` 增量字段，测试 fake 补空实现 |
| `HOME_SPEC` 与「首屏三入口」冲突 | 规范不一致 | 新增 ADR 明确本次层级调整；更新 SPEC 而非静默背离 |
| 通知答题系统改动风险 | 破坏已验收功能 | 本次不改 `notify/` 任何代码；只在 Home 入口层聚合 |
| 多人并发消息乱序 | 体验与数据错误 | 服务端 `seq` 权威 + 客户端去重 + 重连补拉 |
| 密码/邀请安全 | 房间被暴力加入 | 加盐哈希、邀请有效期、频率限制、房间号随机 |

---

## 10. 验收标准（对应用户技术要求）

1. AI 学习中心含普通对话、AI 刷题、协作室三个真实入口，原情景训练完整保留。
2. 普通对话为连续多轮，能引用历史；断网/未配置时如实报错。
3. 模糊查词返回多个真实候选，含释义、音标/读音、词性、例句、匹配理由；可追加条件收敛。
4. 房间支持创建、转换当前对话、邀请链接、房间号+密码、退出、关闭、历史查看。
5. 房间成员共享同一消息流与 AI 上下文；AI 能理解全房历史。
6. 消息实时、带身份与时间；AI 与用户消息明确区分；请求有队列与去重。
7. 断线重连后消息完整、顺序正确、无重复。
8. 房主/成员权限符合矩阵；成员不能删他人消息。
9. AI 能产出单词/语法/例句/题目解析/总结卡片；支持单条、批量、整段总结保存。
10. 笔记为首页一级入口，支持手动创建、从 AI/房间/辞书/KB 保存、分类标签搜索编辑删除、关联词条跳转。
11. 笔记可加入复习队列/学习计划，并在复习与统计中真实生效。
12. 个人笔记与公共房间数据隔离；删除笔记不影响他人。
13. 首页为「计划/复习/笔记」三入口；统计/微学习/成就默认收起可展开；底栏不新增项。
14. Web 与 APK 均通过实际交互验收；原有通知答题、普通通知、词书/学习/复习/统计不回归。

---

## 11. 待确认决策（需在实施前拍板）

1. **后端形态**：是否在仓库内新增 `apps/server`（推荐，Node + Fastify + ws + SQLite），还是接入第三方实时服务？没有后端则多人协作无法真实交付。
2. **AI 模型接入**：是否已有 OpenAI 兼容端点与密钥？密钥只放服务端环境变量；无密钥时先交付代理与失败态，AI 真调用待配置。
3. **APK 联调方式**：本机局域网 + 开发代理，还是部署到公网域名供 APK 真机使用（影响 CORS、HTTPS 与验收方式）。
4. **首批范围**：按 P0→P5 全量推进，还是先交付可离线的 P1/P2（AI 中心+笔记），再独立推进 P3（协作室）？

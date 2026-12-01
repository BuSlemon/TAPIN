# TAPIN 数据架构（DATA_ARCHITECTURE）

> 版本：V1.0（待确认）
> 说明：当前为本地优先单库；本文档定义数据所有权、结构、读写规则与迁移约束。
> 真实存储：`localStorage['wordflow.db.v1']`，`SCHEMA = 2`，120ms 防抖持久化 + `flush()`。

## 1. 数据分层与所有权

| 层 | 数据 | 唯一来源 | 读写方 |
|---|---|---|---|
| 只读语料 | 词库、例句、语法、JLPT、知识库 | `data/*.js` | 所有页面只读 |
| 用户进度 | 掌握、到期、正误、连续 | `Store.progress` | 学习/复习/通知写 |
| 会话 | 当前会话、答案 | `Store.currentSession` | 学习页写 |
| 历史 | 事件、结算、会话记录 | `Store.events/sessions/settlements` | 学习页写，统计页读 |
| 计划/设置 | 计划、偏好、通知、音效 | `Store.plans/settings/prefs` | 设置/计划写 |
| 通知 | 当前通知、历史、统计 | `notifCurrent/notifHistory/notifStats` | 通知模块写 |
| 知识库 | 收藏、浏览、测验 | `kb/kbWords` | 知识库页写 |
| 荣誉/经验 | 成就、EXP 记录 | `achievements/expLog/exp` | 学习/通知写 |

## 2. 顶层结构（真实字段）

```
{
  schemaVersion: 2,
  createdAt, activeLang,
  settings, prefs, plans,
  exp, expLog, streak,
  progress, queues,
  sessions, currentSession, settlements, events,
  notifHistory, notifStats,
  customWords, customDicts,
  grammar, achievements, meta,
  dailyMood, freeStats, interest, recLog,
  kb, kbWords,
  reviewCfg            // 运行时补齐
}
```

> 注意：旧文档曾写 `wordflow_db_v1`，与真实 KEY `wordflow.db.v1` 不符；以代码为准。

## 3. 关键结构

### 3.1 progress（按 wordKey）

```
{ stage, dueAt, seen, correct, wrong, streak, lastSeen, lastResult,
  hidden, notifAttempts, notifCorrect, notifWrong, lastNotifAt }
```

- `stage`：记忆阶段；`dueAt`：下次到期；`streak`：连续正确。
- 通知只写 `notif*`，不得改变 `stage/dueAt` 的正式判定。

### 3.2 session

`db.currentSession` 是按语言保存的**会话 id 映射**，会话本体在 `db.sessions[id]`：

```
currentSession = { ja: 'sess_xxx', en: null }
session = {
  id, lang, kind: 'formal'|'review'|'free'|'kb', date, dictId,
  queueOffset, items[], startAt, finishedAt,
  combo, maxCombo, correctCount, wrongCount, skipCount, hintCount,
  settlementId, exposed
}
item = { wordId, kind, question, answered, correct, hintUsed, skipped,
         choiceId, submitted, timeMs, answeredAt }
```

### 3.3 event

正式/复习事件：

```
{ id, eventId, sessionId, questionId, wordId, lang, type, typeLabel,
  answer, correctAnswer, correct, hintUsed, skipped, ms, at,
  source: 'app_formal'|'app_review'|'extra_challenge', sessionKind }
```

通知事件（`notify.js`）另一形状：

```
{ id, eventId, sessionId: null, questionId, wordId, lang, type, typeLabel,
  answer, correctAnswer, correct, hintUsed, skipped, ms, at,
  source: 'notification' }
```

两者都进入 `events`，统计时必须按 `source` 区分正式与通知口径。

### 3.4 settlement

```
{ id, sessionId, lang, kind, date, dictId,
  formalCompletion, formalScore, formalGrade,
  correctCount, totalCount, wrongCount, skipped, hintCount, maxCombo,
  elapsedMs, fullCombo, extra, finalScore, finalGrade,
  expGained, settled, createdAt }
```

- `finalGrade` 是最终展示评级；EXTRA 成功后 `finalScore/finalGrade` 更新。
- `extra = { eligible, status, wordId, difficulty, answer, correct, bonus, settled }`。

### 3.5 通知

```
settings.notif = { enabled, startHour, endHour, intervalMin, dnd,
  pausedToday, pausedUntil, consecutiveIgnore, nextAt, lastPushAt }
notifCurrent = { id, wordId, lang, question, createdAt, status,
  answerId, correct, answeredAt, reason }
notifHistory[] = { id, wordId, at, answered, correct }
notifStats[date] = { pushed, answered, correct, words, timeMs }
```

### 3.6 计划

```
plans[lang] = { lang, dictId, dailyNew, dailyReview, order,
  startDate: 'YYYY-MM-DD', endDate: 'YYYY-MM-DD',
  weekdays: [0..6], updatedAt }
```

- `dailyNew/dailyReview` 进入队列生成与复习数量。
- `startDate/endDate/weekdays` 用于计划进度统计与提示；缺失时由 `plan()` 自动补齐，无需单独迁移。
- 修改计划不覆盖历史 `sessions/settlements`。

### 3.7 统计口径

- `Store.stats(lang)` 的正式统计包含 `app_formal`、`app_review` 与 `ai_training`。
- 通知事件仍单独统计，不计入正式正确率。
- AI 事件只写 `events`，不更新 `progress` 的 `formalAttempts/stage/dueAt`，因此不改变 SRS。

## 4. 读写规则

1. 页面不得直接访问 localStorage，只能经 `W.Store`。
2. 学习判分、评级、Combo、SRS 只能由 `questions/grade/srs` 计算。
3. 统计页只读，不重算业务规则。
4. 通知模块不得写正式掌握字段。
5. 设置写入失败必须回滚 UI。
6. 导入必须以 `schemaVersion` 校验，失败不覆盖原库。
7. 清空数据必须二次确认，并重建默认库。
8. 任何结构变更必须提升 `schemaVersion` 并在 `migrate()` 中补齐旧字段。

## 5. 数据一致性

- 同一数据只保留一个版本；禁止页面私有副本。
- 会话与事件必须可追溯到 `sessionId`。
- 评级分布以 `settlements` 为准；正确率以 `events` 为准。
- 词库更新不得覆盖用户历史；词条用稳定 `wordKey` 关联。
- 通知统计与正式统计分表，禁止混算。

## 6. 本地优先与同步

当前：
- 全部数据本地；无账号、无云同步。
- 刷新/离线可继续；通知后台受浏览器限制。

未来同步（规划）：
- 云端持久化、多设备同步、账号恢复。
- 同步不得阻塞答题；冲突以版本号/时间戳解决。
- 本地离线记录先写本地，再增量同步。

## 7. 数据分类与保留

| 类别 | 保留策略 |
|---|---|
| 进度/设置 | 长期保留 |
| 会话 | 最近 N 条（需确认上限） |
| 事件 | 统计所需周期，超限归档/裁剪 |
| 结算 | 长期保留（评级历史） |
| 通知历史 | 200–300 条滚动 |
| 通知统计 | 按日保留 |

## 8. 安全与隐私

- 不收集账号密码；当前无服务端。
- 导出文件包含学习数据，提示用户妥善保管。
- 日志不得输出完整数据库或敏感内容。
- 导入文件需校验类型与结构，防止异常数据破坏 UI。

## 9. 迁移与兼容

1. 结构变更：提升 `schemaVersion` → 写迁移函数 → 备份旧库 → 迁移 → 校验。
2. 字段废弃：先保留读取兼容，再在后续版本移除。
3. 词库更新：只增改词条，不删除被进度引用的 `wordKey`。
4. 回滚：保留迁移前快照，失败可恢复。

## 10. 验收清单

- [ ] 所有读写经 Store
- [ ] 进度/事件/结算/通知口径与本文一致
- [ ] 通知不改正式掌握
- [ ] 导入失败不破坏数据
- [ ] 结构变更可迁移
- [ ] 统计与结算可追溯

## 11. 变更记录

| 版本 | 日期 | 内容 |
|---|---|---|
| V1.0 | 2026-11-21 | 初始数据架构，修正存储键名 |

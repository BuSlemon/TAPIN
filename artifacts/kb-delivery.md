# TAPIN 开放式 AI 知识库与近义词语境辨析 · 交付说明

> 交付日期：2026-11-20　范围：纯静态 PWA（无后端、无构建），数据写入 localStorage `wordflow.db.v1`（schema 2）。
> 验收结果：**34 / 34 通过**，明细见 `artifacts/kb-acceptance.json`，截图见 `artifacts/screens/kb-0*.png`。
> 全量源码导出：`FULL_SOURCE.js` + `SOURCE_MANIFEST.txt`（53 个文件）。

---

## 1. 实际实现的模块清单

### 1.1 新增数据层（`data/`）

| 文件 | 内容 |
|---|---|
| `kb-sources.js` | 10 个来源定义：名称、URL、许可协议、许可链接、采集策略（`excerpt-ok` / `knowledge-only`）、商用许可、默认标题、启停状态 |
| `kb-phrases.js` | 20 条固定搭配 / 惯用表达知识条目 |
| `kb-grammar-en.js` | 10 条英语语法知识（结构、接续、限制、易错点） |
| `kb-synonyms-en.js`、`kb-synonyms-en2.js` | 16 组英语近义辨析 |
| `kb-synonyms-ja.js`、`kb-synonyms-ja2.js` | 14 组日语近义辨析（合计 30 组 / 68 个词） |

### 1.2 新增引擎（`js/`）

| 文件 | 职责 |
|---|---|
| `kb-core.js` | 采集素材入库、候选知识提取（本地规则 + 可选远程 AI）、质量检查、四级状态分级、版本记录、纠错、审核入库、废弃、回滚、知识库词表挂载、审计与统计 |
| `kb-tasks.js` | 独立异步任务链：`acquire → extract → verify → ingest → generate`；串行调度、失败重试（2 次）、重复任务识别、任务日志、手动/定时增量更新 |
| `kb-gen.js` | 知识库自动出题：词汇、语法、表达、阅读四大类 11 种题型；每题绑定知识点、答案、解析、难度、来源、校验状态 |
| `kb-syn.js` | 近义辨析 API：按词查询、展示裁剪（默认 1~3 个）、收藏、浏览记录、辨析题生成、混合练习 |

### 1.3 新增界面

| 文件 | 职责 |
|---|---|
| `screens-kb.js` | 知识库后台：概览 / 内容 / 待审核 / 来源 / 任务 五个页签；条目详情（来源追溯、质量检查、版本与回滚）；来源启停、采集、人工导入 |
| `screens-kbquiz.js` | 知识库配套练习页 + 近义词辨析专项练习页 |
| `screens-dict.js`（修改） | 释义页「近义词辨析」区域：核心区别、使用场景、语域、搭配、可替换程度、对比例句、易错提醒；点击近义词跳转、点击例句看翻译、收藏、生成辨析题、查看更多 |

### 1.4 接线与配套（修改）

| 文件 | 改动 |
|---|---|
| `index.html` | 新增 `#screen-kb`、`#screen-kb-item`、`#screen-kb-quiz`、`#screen-syn-quiz`；按序加载 7 个 kb 数据文件与 5 个 kb 脚本 |
| `js/app.js` | 启动时 `W.KB.init()`（幂等，失败不阻塞主流程） |
| `js/recommend.js` | 候选池新增三类提案：知识库新词、近义词辨析、知识库配套练习；`start()` 支持 `cfg.kbQuiz` / `cfg.kbQuizSet`，不创建每日会话 |
| `js/screens-profile.js` | 「我的」新增「语言知识库」入口与摘要 |
| `sw.js` | 缓存版本升至 `tapin-shell-v11`，加入全部 kb 资源，离线可用 |
| `css/wf.css` | `.kb-* / .kbq-* / .syn-*` 样式（与现有紫色粉彩体系一致） |

---

## 2. 数据库与知识结构

### 2.1 存储位置

全部位于 localStorage 根对象 `wordflow.db.v1`：`db.kb`（知识库）、`db.kbWords`（知识库新增词条持久化记录）。

### 2.2 `db.kb`

```js
{
  items: {                     // 候选 / 已入库知识条目
    'kb-vocab-xxxx': {
      id, type,                // vocab | grammar | expression | reading | synonym(虚拟)
      lang, level,
      status,                  // verified | ai-assisted | pending | deprecated
      origin,                  // corpus | editorial | ai
      generatedByAI, engine,   // 生成属性与引擎标识
      payload,                 // 单词：wordId/spelling/kana/pos/def/defEn/level/excerpt
                               // 语法：grammarId/name/structure/connect/meaning/limit/pitfall
                               // 阅读：title/text/level/topic/materialIds
      provenance: [{ sourceId, title, url, license, attribution }],
      checks: [{ id, label, ok, detail }],
      versions: [{ at, note, status, payload }],
      occurrences, published, createdAt, updatedAt
    }
  },
  materials: [{               // 采集素材
    id, sourceId, lang, kind, title, url, author, publishedAt,
    acquiredAt, license, licenseUrl, attribution,
    excerptAllowed, knowledgeOnly, text, hash, structured
  }],
  sources: { jmdict: { enabled, lastRunAt, note } },
  questions: { qid: { id, itemId, type, stem, options, answer, explanation, difficulty, source, status } },
  tasks: { id: { type, input, status, attempts, error, createdAt, startedAt, endedAt } },
  taskLog: [{ at, taskId, type, status, note }],
  audit: [{ at, action, itemId, note }],
  schedule: { enabled, hour, lastRunDay, lastRunAt },
  synFav: [], synStats: {}, quizStats: {},
  seq: 0
}
```

### 2.3 知识库辞书

- 知识库内容不写入用户的每日计划，单独挂载为 `kb-ja` / `kb-en` 辞书。
- 已在基础词库中的词条：只补充 `dicts` 归属与 `kbItemId` 关联，不复制词条、不改变原有学习进度。
- 真正的新词：持久化到 `db.kbWords`，启动时由 `indexKbWords()` 重新挂载。

### 2.4 版本与回滚

`reviseItem()` 在每次修改前追加版本快照；`rollback(id, index)` 恢复指定版本的 payload 与状态；`deprecate()` 标记争议/失效，保留审计记录。更新不覆盖旧版本。

---

## 3. 数据来源与授权管理

| 来源 | 许可 | 策略 | 说明 |
|---|---|---|---|
| JMdict 3.6.2（EDRDG） | CC BY-SA 4.0 | 可摘录 | 日语词条与例句，署名 EDRDG |
| CEFR-J / Octanove | CC BY-SA 4.0 | 可摘录 | 英语分级词表与例句 |
| ECDICT | MIT | 可摘录 | 英汉释义 |
| Open English WordNet 2025 | WordNet License | 可摘录 | 英语词义关系 |
| TAPIN 编辑整理 | TAPIN 原创 | 可摘录 | 编辑辨析内容 |
| Wikipedia 日本語版 API | CC BY-SA 4.0 | 可摘录 | 官方 API，手动/定时触发 |
| Wikipedia English API | CC BY-SA 4.0 | 可摘录 | 官方 API |
| 青空文庫 | 公有领域 | 可摘录 | 手动导入授权文本 |
| NHK Easy News | 版权保留 | **仅知识点提取** | 不保存、不展示原文；禁止再分发 |
| OpenStax 开放教材 | CC BY 4.0 | 可摘录 | 教材语料 |
| JLPT 公开样题 | 官方公开样题 | **仅知识点提取** | 默认关闭，不再分发原文 |

约束落实：

- 只走官方 API / 允许抓取的公开页面 / 人工导入，不绕过登录、付费墙、反爬，不做高频请求。
- 每条素材保存 `sourceId / url / license / licenseUrl / attribution / acquiredAt`，条目通过 `provenance[]` 回溯到素材来源。
- 来源可独立启停，单个来源失效不影响其他来源。
- `knowledge-only` 来源只提取词汇/语法知识点，不保留原文摘录。
- 人工导入表单强制填写标题、原始链接与正文，按来源授权策略标记是否可摘录。

---

## 4. AI 分析与校验流程

```
素材采集(acquire) → 知识提取(extract) → 质量校验(verify) → 入库(ingest) → 自动出题(generate)
```

1. **提取（本地规则）**：匹配已授权词库中的词形/读音/词性/等级/真实例句；从素材中定位包含该词的原句；生成候选条目并去重合并（同词合并 `occurrences`）。
2. **AI 提取（可选）**：仅当用户在设置中填写 `ai.endpoint` 并启用时调用；输出一律标记 `origin='ai'`、`generatedByAI=true`，状态最高为 `ai-assisted`，不会标为 `verified`。上下文不足、存在多解时进入 `pending`。
3. **质量检查（`checksOf`，单词条目 8 项）**：来源可追溯、授权可用、原形与词性、词形与释义、释义完整、原文例句可定位、难度等级、重复内容检测。语法/阅读等类型按对应字段检查。
4. **分级（`statusFrom`）**：
   - 全部通过且来源为真实语料 → `verified`（可进入学习内容）
   - 全部通过但由 AI 生成 → `ai-assisted`（明确标注）
   - 任一检查失败 / 证据不足 → `pending`（仅后台可见，不进推荐）
   - 人工标记争议 / 失效 → `deprecated`（暂停推荐）
5. **入库把关**：`approve()` 拒绝检查未通过的条目；只有 `verified` 才写入 `kb-ja` / `kb-en` 辞书；`materializeWord()` 为已存在的词条补充知识库归属。
6. **AI 与真实语料区分**：条目字段 `origin`、`generatedByAI`、`engine`、`provenance` 全程保留；近义辨析示例统一标注「编辑示例（非真实语料）」。

---

## 5. 近义词辨析示例（真实数据）

英语 `big`（释义页默认展示 2 个近义词）：

- **big**：强调尺寸、体积或程度较大（当前词）
- **large**：偏正式，多用于尺寸、数量和规模，常与抽象名词搭配；场景：新闻、报告、数据描述
- **great**：主要表示程度高、重要性或优秀，不是单纯的尺寸大；场景：评价、抽象程度

例句对比：`a big house` / `a large amount` / `a great idea`；
可替换说明：日常口语描述实物大小可互换；`a large amount`、`a great idea` 不能换成 big。

日语 `見る`：

- **見る**：一般意义上的“看”，范围最广（テレビを見る）
- **観る**：专注欣赏电影、戏剧、比赛（映画を観る）
- **診る**：医生检查、诊察（患者を診る）

词条同时包含：核心区别、使用场景、语域、常见搭配、不自然搭配、可/不可互换理由、对比例句与翻译、易错提醒、来源说明。

交互：默认最多 3 个近义词；点击词条跳转其释义；点击例句展开翻译与说明；收藏；一键生成辨析题；「查看更多」按需展开；**无可靠常用近义词时整个区域不渲染**（验收中 `apple` 页面 `.syn-card` 数量为 0）。

---

## 6. 自动出题示例

题目均绑定知识库条目（`itemId` / `entryId`），保存答案、解析、难度、来源与状态；生成时过滤答案不唯一、选项不足的题。

| 题型 | 示例 |
|---|---|
| `kb-meaning` 释义选择 | 「親切」的意思是？选项含唯一正确答案 |
| `kb-pos` 词性判断 | 「親切」的词性是？ |
| `kb-context` 语境选词 | 从原句挖空，四选一 |
| `kb-spelling` 拼写填空 | 根据释义与首字母拼写 |
| `kb-synonym` 近义辨析 | 由近义词组 `quiz` 生成，答案唯一性校验 |
| `kb-grammar-name/-meaning/-form` | 语法名称、含义、接续 |
| `kb-expression` | 固定搭配选择 |
| `kb-reading-word/-detail` | 阅读词义推断、细节判断 |

练习结果只写入 `db.kb.quizStats` / `db.kb.synStats`，不修改每日任务与自由学习会话。

---

## 7. 测试结果

自动化脚本（Playwright + Chrome，移动端 390×844，屏蔽 Service Worker）覆盖任务书 12 项验收，**34 个断言全部通过**：

| 任务书验收项 | 对应断言 |
|---|---|
| 1 多来源采集与来源追溯 | 1.1–1.4（4 条素材、来源/链接/授权/时间、人工导入、入库 kb-ja） |
| 2 不同语言知识提取 | 2.1 日语 42 条、2.2 英语 22 条 |
| 3 词汇/语法/例句准确性 | 3.1（8 项检查）、3.2 来源、3.3 详情追溯与版本 |
| 4 近义词识别与辨析质量 | 4.1–4.5（30 组库、1~3 展示、核心区别/场景/语域、对比例句、UI 结构） |
| 5 无近义词正确隐藏 | 5.1–5.2（`apple` 区域完全不渲染） |
| 6 点击跳转与专项出题 | 6.1 跳转 `large`；6.2 辨析题作答并写入统计 |
| 7 AI 与原始素材区分 | 7.1 生成属性字段；7.2 例句标注「非真实语料」 |
| 8 重复识别与增量 | 8.1 重复素材不重复入库；8.2 重复任务识别 `duplicate` |
| 9 审核、纠正与回滚 | 9.1 清空释义→`pending`；9.2 校验失败拒绝入库；9.3 版本 4 条可回滚 |
| 10 任务失败恢复 | 10.1 失败记录「来源不存在」；10.2 可重试 |
| 11 推荐联动 | 11.1 候选池含 `kb-new / kb-syn / kb-quiz`；11.2 不写每日任务 |
| 12 学习不受影响 | 12.1 辨析练习不改每日任务；12.2 首页正常；12.3 无控制台错误 |

截图：`artifacts/screens/kb-01-overview.png`（概览）、`kb-02-item.png`（条目追溯）、`kb-03-syn-section.png`（释义页辨析区）、`kb-04-syn-quiz.png`（辨析题）、`kb-05-sources.png`（来源管理）、`kb-06-tasks.png`（任务中心）。

---

## 8. 尚未实现的功能及原因

1. **新闻 / 社交媒体实时抓取未接入**：纯静态 PWA 无后端，浏览器直连受 CORS 限制，且多数新闻/社媒不允许批量抓取。当前以官方 API（Wikipedia）、授权词库、手动导入落地；NHK Easy 仅作为 `knowledge-only` 来源占位。
2. **语义级释义准确性校验**：本地规则只能做结构与证据校验。例如词库自带的「親切 → 种类」中文释义是上游 ECDICT 数据错误，需配置 AI endpoint 做语义复核或人工在审核页纠正（纠正与回滚链路已具备）。
3. **远程 AI 提取默认关闭**：需用户在设置中填写 endpoint 并启用；未配置时全部走本地规则，AI 条目永不标为已验证。
4. **定时任务的实际触发依赖应用打开**：无服务端 cron，`schedule` 在启动/前台运行时检查「每天 03:00 之后」并增量执行一次。
5. **回滚粒度为条目级**：支持条目 payload 与状态回滚；未提供素材级回滚。
6. **近义词组的发现是编辑/授权数据驱动**：不自动从语料挖掘新近义词组；新组需经编辑整理或以 AI 候选 + 人工审核方式加入。
7. **第三语言仅预留接口**：`sources.lang`、`kb-<lang>` 辞书与语言名称映射已通用化，但未内置日语/英语以外的数据。

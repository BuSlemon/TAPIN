# TAPIN 辞书引擎｜架构文档

- 版本：V1.0
- 日期：2026-11-21
- 状态：已实现并通过验收（阶段 0-11）
- 适用范围：`engine/*.js`、`data/dict-cjk-map.js`、`tools/dict/*`、辞书页接入

---

## 1. 目标与边界

### 1.1 目标

为 TAPIN 提供一套**自有、可独立运行、可测试**的多语言辞书引擎，统一完成：

- 词条模型归一与质量分级；
- 多格式词条导入、去重与批次回滚；
- 简繁/中日汉字关联、假名折叠、罗马音双向、日英词形还原；
- 多维索引与多路召回、统一评分、置信度与匹配解释；
- 容错输入（漏字、错字、全半角、长音、大小写、URL/数字/乱码）；
- 同义/反义/关联/词形/翻译关系网络；
- 统一 API（`WF.Dict`），供辞书页与全站复用。

### 1.2 硬性边界

| 约束 | 决策 |
|---|---|
| 运行形态 | 零构建静态 PWA，只部署静态资源 |
| 服务端 | 不引入常驻后端；API 以前端模块门面提供，响应结构与 REST 对齐 |
| 技术栈 | 不更换现有技术栈，引擎为 `engine/*.js` IIFE 模块 |
| 数据权威 | `WF.Store.allWords()` 是词条基础数据的唯一权威来源 |
| 词条主键 | 沿用原 `word.id`；导入词条使用 `imp-<hash>` |
| 同形异读 | 按 `entry_id` 保留，不按拼写合并 |
| UI 体系 | 复用现有 `.word-row` 与设计 Token，不新增独立视觉体系 |

---

## 2. 分层结构

```
engine/
  dict-core.js       命名空间、版本、配置、日志、错误、文本归一、输入识别、纠错距离
  dict-cjk.js        Unihan 简繁/中日关联、假名折叠、罗马音双向
  dict-morph.js      日语词形还原 + 英语 lemmatizer + 不规则表
  dict-model.js      统一词条模型、TAPIN 适配器、质量分级、去重签名、校验
  dict-index.js      精确/前缀/读音/罗马音/别名/Gram/Kanji/释义/近义索引
  dict-match.js      多路召回、合并、评分、排序、置信度、匹配解释、长句切分
  dict-relations.js  关系网络（同义/反义/关联/词形/搭配/翻译）
  dict-ingest.js     JSON/JSONL/CSV/TSV/XML 导入、清洗、去重、批次回滚
  dict-api.js        统一门面 WF.Dict、请求历史、健康检查
data/
  dict-cjk-map.js    Unihan 18.0.0 生成的汉字关联/音训读紧凑表
tools/dict/          数据探针、测试、Unihan 表生成、导入与浏览器验收
```

依赖方向单向向下，页面只允许依赖 `WF.Dict`：

```
index.html
   └─ WF.Dict (dict-api)
        ├─ dict-match ── dict-index ── dict-model ── dict-cjk
        ├─ dict-relations
        └─ dict-ingest
   WF.Store.allWords()  ← 唯一权威数据源
```

`dict-core` 不依赖页面，也不依赖 `WF.Store`，可在 Node 工具链独立运行。

---

## 3. 加载顺序与初始化

### 3.1 浏览器加载顺序（`index.html`）

1. `data/dict-cjk-map.js`（必须在 `WF` 创建之后）
2. `engine/dict-core.js`
3. `engine/dict-cjk.js`
4. `engine/dict-morph.js`
5. `engine/dict-model.js`
6. `engine/dict-index.js`
7. `engine/dict-relations.js`
8. `engine/dict-match.js`
9. `engine/dict-ingest.js`
10. `engine/dict-api.js`

Node 测试通过 `tools/dict/load-app.cjs` 按同一顺序装载，保证测试与线上行为一致。

### 3.2 生命周期

| 阶段 | 行为 |
|---|---|
| `WF.Dict.init()` | 读取 `WF.Store.allWords()` → 构建词条模型 → 构建基础索引 → 状态置 `ready` |
| 首帧之后 | `js/app.js` 通过 `requestIdleCallback`（无则 `setTimeout 1600ms`）调用 `WF.Dict.warmup()` |
| `warmup()` | 构建 `sense → kanji → def` 三个惰性索引，返回 `{ms, lazy}` |
| 检索时 | 若惰性索引未预热，按需构建（仅首次），之后复用 |

初始化不阻塞学习首页；辞书页在引擎未就绪时显示“引擎准备中”，就绪后自动刷新。

---

## 4. 数据流与唯一数据源

```
data/words-*.js + corpus-*.js + zh-overrides.js
        ↓ Store.boot() / buildIndex()
WF.Store.allWords()（47,325 条原始词条）
        ↓ D.model.build() 归一 + 去重
47,324 个统一词条（ja 30,046 / en 17,278）
        ↓ D.index.build()
基础索引 + 按需惰性索引
        ↓ D.match.search()
搜索结果（entry / score / confidence / matched / reasons）
        ↓ WF.Dict.search()
统一响应 { success, data, error, meta }
        ↓
辞书页 / 全站模块（primaryDefinition 等）
```

- 引擎不复制、不改写学习记录与 SRS 数据。
- 导入词条只进入引擎词条模型与导入版本存储，不覆盖原词条与学习历史。
- 中文释义缺失时使用占位，不以英文释义冒充中文。

---

## 5. 统一词条模型

`D.model.normalize(raw)` 输出字段（节选）：

| 字段 | 说明 |
|---|---|
| `entryId` | 唯一主键，沿用原词 id；导入为 `imp-<hash>` |
| `lang` | `ja` / `en` |
| `headword` / `headwordKey` / `headwordCompact` | 原表記、归一键、去分隔紧凑键 |
| `reading` / `readingKey` / `readings` / `readingKeys` | 主读音与备用读音 |
| `romaji` / `romajiKey` | 罗马音原值与紧凑键 |
| `pos` / `posFamily` | 原词性与归一词性族 |
| `levels` | N5-N1 / A1-C2 |
| `senses` | `{pos, defZh, defEn, raw}` |
| `primaryZh` / `primaryEn` | 首义中英文 |
| `forms` / `formKeys` | 词形变化 |
| `synonyms` / `antonyms` / `confusables` / `collocations` | 关系与搭配 |
| `example` / `grammar` / `ipa` / `pitch` / `audio` / `freq` | 展示辅助 |
| `sourceId` / `license` / `ai` | 来源、许可、AI 标记 |
| `quality` / `qualityScore` | `verified(3)` / `reviewed(2)` / `unreviewed(1)` / `ai(0)` |

质量分级规则：

- `generatedByAI === true` → `ai`（最低，不得与人工词条等同）；
- `reviewStatus` 为 `verified/approved` → `verified`；
- `reviewStatus` 为 `reviewed` → `reviewed`；
- 其余 → `unreviewed`。

去重签名 = `lang|headwordKey|readingKey`，同 ID 或同签名仅保留一条；同拼写异读音保留。

---

## 6. 索引体系

### 6.1 基础索引（`build`）

| Map | 键 | 用途 |
|---|---|---|
| `head` | 归一表記 | 精确匹配 |
| `headCompact` | 去分隔紧凑表記 | 空格/标点/全半角容错 |
| `fold` | 汉字折叠键 | 简繁 / 中日新字体互查 |
| `kana` | 归一读音 | 假名精确 |
| `kanaCompact` | 紧凑读音 | 假名容错 |
| `kanaNoLong` | 去长音读音 | 长音写法差异 |
| `readingAlt` | 备用读音 | 多读音 |
| `romaji` | 紧凑罗马音 | 罗马音精确 |
| `romajiLoose` | 宽松罗马音 | 长音/训令式差异补召回 |
| `romajiSay` | 助词实际读音罗马音 | は→wa、へ→e、を→o |
| `form` | 词形变化 | 食べました → 食べる |
| `collocation` | 搭配 | 搭配召回 |
| `rel` | 近义/反义/易混 | 关系召回 |

基础索引另建 `edgeFirst` / `edgeLast`（`首字|长度`、`末字|长度`）分桶，供纠错扫描使用。

### 6.2 惰性索引（`ensure` / `warm`）

| 名称 | 构建耗时（Node 实测） | 用途 |
|---|---|---|
| `sense` | 53ms | 释义片段 |
| `kanji` | 89-231ms | 汉字反查 |
| `def` | 815-1356ms | 中文/英文释义词元 |

### 6.3 实测规模（47,324 条）

| 索引 | 键数 |
|---|---|
| `head` | 47,020 |
| `fold` | 47,008 |
| `kana` | 26,931 |
| `romaji` | 26,746 |
| `romajiLoose` | 12,135 |
| `form` | 32,072 |
| `rel` | 18,701 |
| `def` | 105,978 |
| `kanji` | 4,043 |

基础索引构建约 1.5s（Node 桌面），惰性索引由首帧后空闲预热承担。

---

## 7. 召回与排序

### 7.1 召回通道与基础分

| 通道 | 基础分 | 说明 |
|---|---|---|
| `exact` | 1.00 | 表記精确 |
| `headCompact` | 0.98 | 紧凑表記精确 |
| `kana` | 0.96 | 读音精确 |
| `fold` | 0.95 | 简繁 / 中日折叠 |
| `romaji` | 0.94 | 罗马音精确（宽松键 -0.06） |
| `form` | 0.92 | 词形变化 |
| `readingAlt` | 0.90 | 备用读音 |
| `morph` | 0.88 | 词形还原 |
| `romajiSay` | 0.86 | 助词实际读音 |
| `prefixHead` / `prefixKana` / `prefixRomaji` | 0.78 / 0.74 / 0.70 | 前缀补全 |
| `segment` | 0.64 | 长句切分片段 |
| `collocation` | 0.60 | 搭配 |
| `substring` | 0.55 | 子串兜底（仅零结果时） |
| `kanji` | 0.50 | 汉字反查 |
| `rel` | 0.47 | 近义/反义/易混 |
| `sense` / `def` | 0.40 / 0.36 | 释义召回 |
| `fuzzy1` / `fuzzy2` | 0.60 / 0.50 | 编辑距离 1 / 2，按共同前后缀加分；候选长一个字且首尾一致再加 0.02 |

### 7.2 合并与排序

- 同一条目多路命中：保留最高基础分，额外通道最多加 0.03。
- 排序依次比较：最终分 → 语言偏好 → 等级（N5/A1 优先）→ 词条长度 → `entryId`。
- 置信度：`score ≥ 0.85` 为 `high`，`≥ 0.60` 为 `medium`，其余 `low`。
- 每条结果携带 `reasons[]`（通道、分数、命中文本）与 `matched`，供 UI 展示匹配依据。

### 7.3 特殊输入

| 输入 | 行为 |
|---|---|
| 空查询 | `EMPTY_QUERY`，无结果 |
| 超过 120 字符 | `QUERY_TOO_LONG` |
| URL / 邮箱 | `UNSUPPORTED_URL`，零召回 |
| 纯数字 | `UNSUPPORTED_NUMBER`，零召回 |
| 纯乱码（如 `ーーーー`） | 纠错前置校验拦截，零误召回 |
| CJK 无空格文本 > 10 字 | `sentence`，贪心切分并标记 `degraded` |

---

## 8. 关系网络

`D.relations` 支持类型：`synonym / antonym / related / form / variant / collocation / translation`。

- 构建时从词条 `synonyms/antonyms/confusables/collocations/forms` 生成边；
- 同形词目标按 `entryId` 关联，找不到目标时保留 `label` 与来源；
- 翻译关系按“对译线索”生成，使用 `glossSegments` + 精确 `primaryZh` 约束，避免噪声；
- 每条边带 `source`、`confidence`，支持 `add` / `remove`；
- `of(entryId, {translation:false})` 可关闭翻译关系。

---

## 9. 导入生产线

- 支持格式：JSON、JSONL、CSV、TSV、XML；SQLite 明确拒绝并提示先导出。
- 限制：单次 ≤ 8MB、≤ 20,000 条。
- 流程：解析 → 字段归一 → 质量分级 → 去重 → 批次写入 → 重建索引。
- 批次记录保存于 `localStorage`（`D.ingest.STORAGE_KEY`），支持 `rollback(batchId)`。
- AI 生成内容标记 `generatedByAI`，质量分为 `ai`，不得直接视为权威词条。
- 导入失败不改变现有数据；回滚后词条与索引恢复到导入前状态。

---

## 10. API 门面

`WF.Dict` 是唯一对外接口，详见 [API.md](API.md)。设计要点：

- 统一响应 `{success, data, error, meta:{requestId, kind, elapsed, at, api}}`；
- 每个请求独立 `requestId`，`history()` 可追溯最近 40 条；
- `*Async` 版本支持 `AbortSignal` 与 `timeout`；
- 错误码稳定，便于 UI 与测试断言；
- 与未来 REST 结构兼容，迁移时无需重写调用方。

---

## 11. 性能设计

| 手段 | 目的 |
|---|---|
| 基础索引 O(1) Map 查询 | 常规检索不做全表扫描 |
| 惰性索引 + 空闲预热 | 首屏不承担 def 索引约 1.4s 构建 |
| 子串扫描仅在零结果时兜底 | 避免每次查询遍历 4.7 万条 |
| 纠错按首尾字分桶 | 候选量从全表降到数百 |
| 词条预存 `headwordCompact` | 避免查询期重复 compact |
| 前缀扫描有上限 | 控制长词/短前缀爆炸 |
| `requestId` | 过期响应不覆盖新结果 |

实测稳态：P50 0.26ms、P95 4.62ms、max 22.80ms（见 [TEST_REPORT.md](TEST_REPORT.md)）。

---

## 12. 错误、日志与可观测

- `D.log` 分级记录 `INFO/WARN/ERROR/DEBUG`，内存保留最近 200 条。
- 错误对象统一 `{code, message, detail}`，错误码定义于 `D.ERRORS`。
- `WF.Dict.health()` 返回就绪状态、词条数、索引规模、导入统计、延迟均值与最大值、最近错误。
- `WF.Dict.stats()` 汇总模型、索引、导入、关系版本信息。
- 页面侧：搜索失败显示明确提示，不白屏；低置信结果带标记。

---

## 13. 关键架构决策

| 决策 | 原因 | 替代方案与取舍 |
|---|---|---|
| 纯前端引擎 + Node 工具链 | 部署平台仅静态资源 | 常驻后端不可行；未来可把 `WF.Dict` 迁到 REST |
| `WF.Store` 为唯一数据源 | 避免词条双份维护 | 引擎内复制词库会导致学习记录与词条漂移 |
| `entry_id` 为唯一键 | 同形异读不能合并 | 按拼写合并会丢词义与读音 |
| 惰性索引 + 预热 | 首屏与检索延迟兼顾 | 全量预建会拖慢启动；全惰性会让首次查询卡顿 |
| 子串仅兜底 | 控制最坏延迟 | 每次全表扫描导致 P95 超过 100ms |
| 纠错用首尾字分桶 | 控制候选规模 | 全表编辑距离不可接受 |
| Unihan 只取权威变体字段 | 防止过度等价 | 自造简繁表会引入错误等价 |
| AI 内容默认 `ai` 级 | 保护词库可信度 | 未校验 AI 内容不得冒充权威词条 |

---

## 14. 扩展指南

### 新增召回通道

1. 在 `dict-index.js` 增加 Map 与构建逻辑，并在 `stats().maps` 登记；
2. 在 `dict-match.js` 的 `SCORE` 增加基础分，在主流程插入召回；
3. 在 `reasons` 中保留通道名，补充 `tools/dict/test-match.cjs` 断言；
4. 更新本文档与 `API.md`。

### 新增语言

1. 在 `dict-model.js` 扩展 `lang` 归一与词性映射；
2. 在 `dict-morph.js` 增加对应词形规则；
3. 在 `dict-core.js` 的输入识别中加入文字系统判断；
4. 增加该语言的指标样本与浏览器验收用例。

### 迁移到 REST

保持 `WF.Dict` 方法签名与响应结构不变，将内部实现替换为 `fetch('/api/v1/dict/...')`；`requestId`、错误码、分页字段已与 REST 对齐。

---

## 15. 已知限制

- 同步引擎无法在执行中真正中断；`*Async` 的超时按实际耗时判定并返回 `TIMEOUT`，调用方应丢弃结果。
- `def` 惰性索引构建实测 1.1-2.0s，未预热时首次释义类查询会变慢；应用已用空闲预热规避。
- 子串召回无独立索引，仅在零结果时兜底，超大结果集仍受 `substringCandidates` 限制。
- 中文释义缺口以占位显示，不以英文冒充；补齐依赖 `data/zh-overrides.js` 持续维护。
- 导入词条不参与 `WF.Store` 的学习队列，需后续产品化接入。

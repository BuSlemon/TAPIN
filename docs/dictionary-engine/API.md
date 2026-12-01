# TAPIN 辞书引擎｜API 文档

- 版本：`v1`（`WF.Dict.VERSION`）
- 日期：2026-11-21
- 入口：`window.WF.Dict`
- 适用：辞书页、全站模块、Node 测试（经 `tools/dict/load-app.cjs`）

---

## 1. 通用约定

### 1.1 响应结构

所有方法返回统一结构：

```js
{
  success: true,
  data: {},          // 成功时为业务数据
  error: null,       // 失败时为 { code, message, detail }
  meta: {
    requestId: 'search-1a-...',
    kind: 'search',  // search | suggest | entry | relations | import | ...
    elapsed: 1,      // 毫秒
    at: 1763700000000,
    api: 'v1'
  }
}
```

失败时 `success:false`、`data:null`，`error.code` 为稳定错误码。

### 1.2 错误码

| code | 含义 |
|---|---|
| `INVALID_QUERY` | 查询参数不合法（空查询、非文本） |
| `QUERY_TOO_LONG` | 超过 120 字符 |
| `ENGINE_NOT_READY` | 引擎未初始化或初始化失败 |
| `ENTRY_NOT_FOUND` | 词条不存在 |
| `INVALID_FORMAT` | 导入格式不支持或内容为空 |
| `PARSE_FAILED` | 导入内容解析失败 / 超限 |
| `IMPORT_EMPTY` | 没有可导入的有效词条 |
| `BATCH_NOT_FOUND` | 导入批次不存在 |
| `TIMEOUT` | 异步查询超时 |
| `CANCELLED` | 查询被 `AbortSignal` 取消 |
| `INTERNAL_ERROR` | 引擎内部异常（带 detail） |

### 1.3 检索结果码（`data.codes`）

| code | 含义 |
|---|---|
| `EMPTY_QUERY` | 空查询 |
| `QUERY_TOO_LONG` | 查询过长 |
| `UNSUPPORTED_URL` | URL / 邮箱，不查询 |
| `UNSUPPORTED_NUMBER` | 纯数字，不查询 |
| `UNSUPPORTED_KANA_ONLY` | 仅假名且无足够信息 |
| `NO_RESULT` | 无匹配 |

### 1.4 初始化

引擎必须先初始化，否则除 `versions/stats/reset` 外的查询返回 `ENGINE_NOT_READY`：

```js
WF.Dict.init();                 // 同步：适配 Store 词条 + 构建基础索引
await WF.Dict.initAsync();      // 异步包装，支持 {timeout, signal}
WF.Dict.warmup();               // 空闲预热惰性索引，返回 {ms, lazy}
WF.Dict.ready();                // true | false
```

---

## 2. 检索

### `search(query, opts?)`

```js
var res = WF.Dict.search('ちゅうごく', { lang: 'ja', limit: 10 });
```

| 参数 | 类型 | 说明 |
|---|---|---|
| `query` | string \| number | 查询文本 |
| `opts.lang` | `'ja'` \| `'en'` | 只返回指定语言 |
| `opts.limit` | number | 1-200，默认 60 |
| `opts.offset` | number | 分页偏移，默认 0 |
| `opts.dictId` | string | 只返回属于该辞书的词条 |
| `opts.minScore` | number | 最低最终分过滤 |
| `opts.langHint` | `'ja'` \| `'en'` | 纯汉字查询的语言提示 |

`data` 结构：

```js
{
  query: 'ちゅうごく',
  detected: {
    raw, query, length, type,        // type: char | word | phrase | sentence
    script, counts, language,        // language: ja | han | en | unknown
    hasKana, hasHan, hasLatin,
    isUrl, isNumber, isRomajiCandidate, hasSpace
  },
  total: 12,
  offset: 0,
  limit: 10,
  results: [
    {
      entry: { /* 统一词条模型，见 ARCHITECTURE.md §5 */ },
      score: 0.96,
      confidence: 'high',            // high | medium | low
      matched: 'ちゅうごく',
      reasons: [{ channel: 'kana', score: 0.96, detail: 'ちゅうごく' }]
    }
  ],
  degraded: false,                   // 长句切分时为 true
  notes: [],
  codes: [],
  took: 1,
  notice: ''                         // 面向用户的中文提示
}
```

排序规则：最终分 → 语言偏好 → 等级（N5/A1 优先）→ 词条长度 → `entryId`。

### `searchAsync(query, opts?)`

返回 `Promise<响应>`；`opts.signal` 支持取消，`opts.timeout`（毫秒）超时返回 `TIMEOUT`。
注意：同步引擎无法在执行中真正中断，超时按实际耗时判定，调用方应丢弃该结果。

---

## 3. 补全建议

### `suggest(query, opts?)`

| 参数 | 说明 |
|---|---|
| `opts.limit` | 1-20，默认 8 |
| `opts.lang` | 语言过滤 |
| `opts.langHint` | 语言提示 |

`data`：

```js
{
  query: 'ちゅう',
  total: 8,
  items: [
    { entry: {...}, score: 0.78, matched: '中国', channel: 'prefixHead' }
  ]
}
```

`channel` 为命中的首个通道（`prefixHead` / `prefixKana` / `prefixRomaji` / `form` / `exact`）。

### `suggestAsync(query, opts?)`

同 `searchAsync`，支持 `signal` 与 `timeout`。

---

## 4. 词条

### `entry(id, opts?)`

| 参数 | 说明 |
|---|---|
| `id` | `entryId` |
| `opts.relations` | 默认 `true`；`false` 时不返回关系 |
| `opts.translation` | 默认 `true`；`false` 时关系不含翻译线索 |

`data`：

```js
{
  entry: { /* 统一词条模型 */ },
  primary: { index: 0, pos: '名词', text: '中国', def: '...', defEn: '...' },
  relations: { /* 见 §5，可通过 opts.relations=false 省略 */ }
}
```

### `primaryDefinition(input, opts?)`

`input` 可为 `entryId` 或词条对象。返回：

```js
{
  entryId: 'jmdict-...',
  headword: '中国',
  reading: 'ちゅうごく',
  lang: 'ja',
  pos: '名词',
  text: '中国',
  def: '',
  defEn: 'China'
}
```

供学习页、通知、考试等模块统一取首义，避免各自实现取值规则。

---

## 5. 关系网络

### `relations(entryId, opts?)`

`opts.translation` 默认 `true`。`data` 按类型分组：

```js
{
  entryId: 'jmdict-...',
  groups: {
    synonym:     [{ id, entryId, type, label, source, confidence, direction }],
    antonym:     [],
    related:     [],
    form:        [],
    variant:     [],
    collocation: [],
    translation: []
  },
  total: 12,
  built: true
}
```

- 每条边带 `source`（如 `entry.synonyms`）与 `confidence`；
- 找不到目标词条时保留 `label`，`entryId` 为 `null`；
- 翻译关系仅取中文首义精确匹配，避免释义噪声。

---

## 6. 导入与版本

### `importText(text, opts?)`

| 参数 | 说明 |
|---|---|
| `text` | 导入内容（≤ 8MB） |
| `opts.format` | `json` / `jsonl` / `csv` / `tsv` / `xml`；缺省按内容探测 |
| `opts.fileName` | 记录用文件名 |
| `opts.source` / `opts.license` | 来源与许可 |
| `opts.defaultLang` | 缺省语言，默认 `ja` |
| `opts.allowReviewedAI` | 允许人工复核过的 AI 内容按 reviewed 计入 |

`data`：

```js
{
  ok: true,
  batchId: 'imp-...',
  format: 'json',
  counts: { parsed: 2, accepted: 2, duplicates: 0, rejected: 0, aiReviewed: 0 },
  entries: 47326,
  buildMs: 2100,
  persisted: true,
  errors: []
}
```

限制：单次 ≤ 20,000 条；SQLite 拒绝并提示先导出为 JSON/CSV。

### `rollback(batchId, opts?)`

回滚指定批次并重建模型与索引：

```js
{ ok: true, batchId: 'imp-...', status: 'rolled-back', removed: 2, entries: 47324, buildMs: 2000, persisted: true }
```

### `reindex(opts?)`

重建词条模型、索引与关系图（导入批次会重新叠加）：

```js
{ entries: 47324, buildMs: 2200, indexes: {...}, relations: true }
```

### `versions()`

```js
{ items: [{ batchId, status, format, fileName, source, license, createdAt, rolledBackAt, counts, entries }], total: 1 }
```

---

## 7. 运行状态

### `stats()`

```js
{
  entries: 47324,
  byLang: { ja: 30046, en: 17278 },
  quality: { verified: 0, reviewed: 0, unreviewed: 0, ai: 0 },
  indexes: { entries, built, builtAt, maps: {...}, lazy: {...} },
  imported: { batches, activeBatches, importedEntries, rejectedEntries, duplicateEntries, limits, ... },
  relations: { built: true, entries, edges, byType },
  versions: { engine: '1.0.0', model: '1.0', index: '1.0', rank: '1.0', api: 'v1' }
}
```

### `health()`

```js
{
  status, ready, entries, initMs, readyAt, uptime,
  storage: { available, key },
  indexes, imported,
  relations: { built },
  latency: { count, avg, max },
  requests: 12,
  lastError: null,
  versions
}
```

### `history(limit?)`

返回最近请求记录（1-40 条）：`{ requestId, kind, at, elapsed, status, query }`。

### `logs(level?, limit?)`

返回内存日志（最近 200 条），级别 `info/warn/error/debug`。

### `reset()`

仅重置门面状态（`status/history/lastError`），不修改词条、索引与导入批次。测试用。

---

## 8. 使用示例

### 辞书页检索

```js
var res = WF.Dict.search(text, { limit: 20 });
if (!res.success) { showNotice(res.error.message); return; }
if (res.data.codes.indexOf('NO_RESULT') >= 0) { showEmpty(); return; }
render(res.data.results); // 按 confidence / reasons 展示匹配依据
```

### 全站取首义

```js
var r = WF.Dict.primaryDefinition(word.id);
var zh = r.success ? r.data.text : '';
```

### 可取消搜索

```js
var ctrl = new AbortController();
WF.Dict.searchAsync('taberu', { limit: 10, signal: ctrl.signal, timeout: 2000 })
  .then(function (res) { if (res.success) render(res.data); });
ctrl.abort(); // 返回 CANCELLED，不会再渲染
```

### 导入后回滚

```js
var imp = WF.Dict.importText(csv, { format: 'csv', fileName: 'demo.csv' });
if (!imp.success) return showError(imp.error);
WF.Dict.rollback(imp.data.batchId);
```

---

## 9. 兼容性

- `WF.Dict.VERSION === 'v1'`；
- 方法名、响应结构、错误码在 v1 内保持稳定；
- 迁移到 REST 时保持同结构：`success/data/error/meta`，`requestId` 与分页字段不变。

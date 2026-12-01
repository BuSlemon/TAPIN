# TAPIN 双语言真实词库 · 实施计划与现状

> 本文件记录数据源调查结论、缓存位置与字段结构。**真实数据已入库并接入前端**，实际统计、测试与授权说明见 `docs/tapin-corpus-report.md`。

## 1. 已下载的真实数据源

缓存目录：`tools/import/.cache/`，登记表：`tools/import/source_registry.json`（含仓库、Release 版本、授权、SHA256、大小、下载时间）。

| 缓存文件 | 来源 | 实际内容 | 体量 |
| --- | --- | --- | --- |
| `jmdict_common.bin` (zip) | `scriptin/jmdict-simplified` Release 3.6.2+20261116213322 | `jmdict-eng-common-3.6.2.json`，22,661 个 common 词条 | 1.4 MB |
| `jmdict_examples.bin` (zip) | 同上 | `jmdict-examples-eng-3.6.2.json`，例句在 `sense[].examples[]` | 13.9 MB |
| `kanjidic2.bin` (zip) | 同上 | `kanjidic2-en-3.6.2.json` | 1.2 MB |
| `jlpt_n5..n1` (CSV) | `stephenmk/yomitan-jlpt-vocab` `original_data/` | 列：`jmdict_seq,kana,kanji,waller_definition`；N5 684 / N4 640 / N3 1730 / N2 1812 / N1 3427，共 8,293 | 0.4 MB |
| `cefr_wordlist` (CSV, 分号) | `bonkey/words-cefr-dataset` `datasets/word_list_cefr.csv` | 列：`headword;pos;CEFR;CoreInventory 1;CoreInventory 2;Threshold`；A1 1200 / A2 1443 / B1 2486 / B2 2859，共 7,988，**无 C1/C2** | 0.2 MB |
| `ecdict.bin` (zip → `ecdict.db`) | `skywind3000/ECDICT` Release 1.0.28 `ecdict-sqlite-28.zip` | SQLite 表 `stardict`，3,402,564 行；字段 `word, phonetic, definition, translation, pos, collins, oxford, tag, bnc, frq, exchange`；`bank` 实测含多个中文义项 | 211 MB |
| `ewn_json.bin` (zip) | `globalwordnet/english-wordnet` 2025 | `entries-*.json`、`adj.*.json` 等，含同义/反义/例句 | 9.8 MB |

### C1/C2 补充源（已调查，尚未纳入下载器）

- `michigan-musicer/cefr-text-vocab-scanner` 的 `octanove-vocabulary-profile-c1c2-1.0.csv`：2,182 词（C1 1,129 / C2 1,053），列 `headword,pos,CEFR,notes`，README 标注来自 `openlanguageprofiles/olp-en-cefrj`。
- 该仓库未声明 SPDX 授权；导入报告中必须单独标注“CEFR-J / Octanove Vocabulary Profile，再分发条款需确认”。

### 日语中文释义

- JMdict 无中文；没有找到可追溯且开源的中日词典（搜索结果多为 LLM 生成，禁止使用）。
- 方案：保留现有 120 个精讲词的人工中文释义；其余词条用 **ECDICT 反查英文 gloss** 生成派生中文（去掉 `to `、括号说明，仅单词 gloss 精确匹配），标记 `zhSource: "ecdict-derived"`。不伪造、不调用 AI；报告单独给“人工中文 / 派生中文 / 暂无中文”覆盖率。

## 2. 计划入库结构（SQLite）

`tools/import/tapin.db`：

- `source_registry(id, name, repo, release, asset, license, attribution, sha256, downloaded_at)`
- `dataset_versions(lang, dataset, version, imported_at, source_sha, stats_json)`
- `languages(code, name)`
- `words(id, lang, spelling, normalized, kana, romaji, ipa, pos, level, freq_rank, source_id, source_entry_id, zh_source, raw_json, created_at)`
- `word_senses(word_id, idx, pos, def_en, def_zh)`
- `word_forms(word_id, form, kind)`
- `pronunciations(word_id, accent, ipa, audio)`
- `examples(id, word_id, text, trans_en, trans_zh, source, license, external_id)`
- `dictionaries(id, lang, level, name, kind, source, license, version)`
- `dictionary_words(dict_id, word_id)`
- `kanji(character, on_yomi, kun_yomi, meanings, jlpt, grade, stroke_count)`
- `word_relations(word_id, related_word, kind)`
- `user_word_progress` / `word_review_history`：仅存导入器的用户数据快照/说明，真实进度仍在浏览器 `wordflow.db.v1`，**词库更新绝不覆盖**。

导入幂等：`words` 以稳定 ID 为主键（日：`ja-jmdict-<seq>`，英：`en-<normalized>`），`INSERT ... ON CONFLICT DO UPDATE` 只更新词典字段，不动用户表。

## 3. 前端导出格式（保持现有 API）

生成 `data/corpus-ja.js`、`data/corpus-en.js`：

```js
W.JA_CORPUS = [ /* 紧凑数组，字段顺序固定，运行时展开 */ ];
W.EN_CORPUS = [];
W.CORPUS_META = { ja: {...覆盖统计...}, en: {...} };
```

运行时在 `Store.buildIndex()` 中把紧凑元组展开成现有的 word 对象（`id/lang/spelling/kana/romaji/ipa/pos/level/senses/example/forms/synonyms/antonyms/sourceId/license/dicts/...`）。

词条上限（控制首屏体积，报告实际值）：
- 日语：JLPT N5-N1 全量约 8,293 + 未分级 common 词（按频率/短词优先，最多 2,000）。
- 英语：CEFR A1-B2 7,988 + Octanove C1/C2 2,182，去重后约 9,500；无等级补充词最多 1,000。

## 4. 前端改造点

1. `index.html` 加载 `data/corpus-ja.js`、`data/corpus-en.js`（在 `store.js` 之前）。
2. `store.js`：`buildIndex()` 合并 `W.JA_CORPUS/W.EN_CORPUS` 展开结果；新增 `ja-unrated`/`en-unrated` 词库。
3. `data/dictionaries.js`：修正 source/license/version；新增未分级词库条目。
4. `screens-dict.js`：
   - 词表页分页（首批 60，滚动/按钮加载更多），避免 3,000+ 行 DOM。
   - 搜索保留现逻辑（跨全部词条，最多 40 条），增加按等级/词性筛选。
   - 词条详情展示多义项、词形、来源、授权、中文/英文释义；缺失字段显示“暂无数据”。
5. 学习队列按计划里的 `dictId` 抽词（现有 `buildQueue` 已按 `plan.dictId`），确认未分级词库可用。
6. 统计页按语言、按等级统计（现有 `dictStats` 需支持大词表缓存）。

## 5. 剩余步骤

1. 把 Octanove C1/C2 加入下载器并下载；确认 OLP 授权描述。
2. 编写 `tools/import/build_corpus.py`：解析、清洗、去重、等级匹配、SQLite 入库、导出紧凑 JS。
3. 导出覆盖率统计（成功词条、等级分布、未分级、释义/发音/例句覆盖率）。
4. 前端接入并按上节改造。
5. 浏览器测试：语言切换、等级切换、搜索、学习、复习、结算、通知、进度保存。
6. 重复导入两次验证幂等；模拟增量更新验证用户进度不被覆盖。
7. 输出 `docs/tapin-corpus-report.md`，部署云端沙盒并给出地址。

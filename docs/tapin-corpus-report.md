# TAPIN 双语言真实词库 · 实施与验收报告

> 生成时间：2026-11-20（Asia/Shanghai）
> 统计来源：`tools/import/tapin.db` 实际查询 + `tools/import/corpus_stats.json`
> 所有数字均由导入器从真实数据计算，未经估算。

---

## 1. 结论

| 项目 | 结果 |
| --- | --- |
| 日语真实词库 | 已接入，9,701 词条（N5-N1 共 7,701 + 未分级 2,000） |
| 英语真实词库 | 已接入，9,536 词条（A1-C2 共 8,796 + 未分级 740） |
| 前端合并后总词条 | 19,345（含原有 108 个人工精讲词，按拼写去重） |
| 统一数据库 | `tools/import/tapin.db`（SQLite，17.5 MB，15 张表） |
| 前端语料 | `data/corpus-ja.js` 3.0 MB、`data/corpus-en.js` 4.2 MB |
| 重复导入 | 幂等：两次构建文件 SHA256 完全一致，词条数不变 |
| 用户进度 | 词库更新不触碰浏览器 `wordflow.db.v1`，实测刷新/切换语言均保留 |
| 虚假数据 | 无。无词条、释义、例句由 AI 生成；缺失项显示“暂无数据” |

---

## 2. 数据源调查与实取

全部通过 `api.github.com` 获取（当前网络下 `github.com` / `raw.githubusercontent.com` 直连不可用），
下载结果与校验值登记在 `tools/import/source_registry.json`，并写入数据库 `source_registry` 表。

| 数据源 | 仓库 | 版本 | 授权 | 实际文件 | SHA256（前 16 位） |
| --- | --- | --- | --- | --- | --- |
| JMdict（全量） | `scriptin/jmdict-simplified` | 3.6.2+20261116213322 | CC BY-SA 4.0 | 219,127 词条 | `956a1cbd6478b86b` |
| JMdict common | 同上 | 3.6.2+20261116213322 | CC BY-SA 4.0 | 22,661 词条 | `02dd1b410cbe56dd` |
| JMdict examples | 同上 | 3.6.2+20261116213322 | CC BY-SA 4.0 | Tatoeba 关联例句 | `477e868ef421caae` |
| KANJIDIC2 | 同上 | 3.6.2+20261116213322 | CC BY-SA 4.0 | 10,384 汉字 | `929c5b0401fb7cb0` |
| Yomitan JLPT | `stephenmk/yomitan-jlpt-vocab` | main（CSV） | CC BY-SA 4.0 | N5 684 / N4 640 / N3 1730 / N2 1812 / N1 3427 | 见 registry |
| CEFR 词表 | `bonkey/words-cefr-dataset` | main | MIT（代码）/ 数据来源见 README | 7,988 行（A1-B2） | `c5e381905a87b47b` |
| Octanove C1/C2 | `michigan-musicer/cefr-text-vocab-scanner` | main | 仓库未声明 SPDX，数据来自 OLP/CEFR-J | 2,182 词 | `14b4de99005c6bb8` |
| ECDICT | `skywind3000/ECDICT` | 1.0.28 | MIT | 3,402,564 行 SQLite | `ea01f76a3b335102` |
| Open English WordNet | `globalwordnet/english-wordnet` | 2025-edition | Princeton WordNet License | 73 个 JSON 文件 | `7d749f6e2c39e697` |

### 2.1 数据源检查记录

- 全部仓库真实存在、可访问，均取到实际数据文件（非仅 README）。
- 字段结构已逐一确认：JMdict `words[].kanji/kana/sense[].gloss/partOfSpeech`；JLPT CSV `jmdict_seq,kana,kanji,waller_definition`；CEFR CSV 分号分隔 `headword;pos;CEFR`；ECDICT `word,phonetic,definition,translation,exchange,bnc,frq`；EWN `entries-*.json` + 按词性拆分的 synset JSON。
- 重复与冲突处理：以 JMdict 为日语唯一词条基座，JLPT 只提供等级标签（按 `jmdict_seq` 匹配）；英语以 CEFR 词表为等级基座，ECDICT 提供中文/音标/词形，EWN 提供词义关联，同一拼写只保留一个词条。
- 未能使用的源：Tatoeba 官方下载站、`github.com` 直连在本机网络不可达；JMdict examples 已内置 Tatoeba 关联例句，因此不再单独抓取。
- 授权风险：`c1c2` 仓库未声明 SPDX，导入报告中单独标注；若需商业再分发，使用前需向 CEFR-J / OLP 确认条款。

---

## 3. 数据库架构

`tools/import/tapin.db` 表结构（详见 `tools/import/build_corpus.py` 的 `SCHEMA`）：

| 表 | 作用 |
| --- | --- |
| `languages` | ja / en |
| `words` | 词条核心（稳定 ID、拼写、读音、音标、词性、等级、词频、来源、中文来源） |
| `word_senses` | 多词义（词性、英文释义、中文释义） |
| `word_forms` | 词形变化 / 其他写法 |
| `pronunciations` | 罗马音或音标；音频字段为空（无授权音频源） |
| `examples` | 例句与翻译、语料来源、授权 |
| `dictionaries` / `dictionary_words` | 分级词库与词条多对多 |
| `kanji` / `kanji_readings` | KANJIDIC2 汉字补充库（10,384 字、74,863 条读音） |
| `word_relations` | 同义 / 反义关联 |
| `source_registry` | 数据源、版本、授权、署名、SHA256、下载时间 |
| `dataset_versions` | 每次导入的版本记录与统计快照 |
| `user_word_progress` / `word_review_history` | 预留的用户学习表；实际进度仍在浏览器 localStorage，导入器绝不覆盖 |

设计要点：

1. 稳定 ID：日语 `ja-jmdict-<JMdict seq>`，英语 `en-<normalized>`，重复导入不会产生新 ID。
2. 日语/英语共用核心结构，语言特有字段（kana、romaji、ipa、freq）允许为空。
3. 单词可关联多词义、多词性、多词库；`dicts` 支持同一词进入多个等级/专题。
4. 原始词条可追溯：`words.source_entry_id` + `source_registry.sha256` + 保留在 `.cache/` 的原始文件。
5. 增量更新策略：导入时删除同语言词典内容再写入；用户表、来源表、版本日志保留。
6. 索引：`(lang, level)`、`spelling`、`kana`、`dictionary_words(dict_id)`、`examples(word_id)`。

---

## 4. 实际统计（数据库查询结果）

### 4.1 日语

| 指标 | 数值 |
| --- | --- |
| 成功导入词条 | **9,701** |
| N5 / N4 / N3 / N2 / N1 | 654 / 619 / 1,638 / 1,736 / 3,054 |
| 未分级 | 2,000（JMdict common 中无 JLPT 等级，按词频标记排序） |
| 词义总数 | 18,250 |
| 多词义词条 | 4,238（43.7%） |
| 假名覆盖率 | 100% |
| 罗马音覆盖率 | 100%（由假名机械转写，非词典标注） |
| 中文释义覆盖率 | **82.9%**（8,041 条，全部为 ECDICT 英文释义反查派生） |
| 英文释义覆盖率 | 100%（JMdict gloss） |
| 例句覆盖率 | **79.6%**（7,725 条，Tatoeba via JMdict examples） |
| 例句中文翻译 | 0%（JMdict examples 未提供中文句对，界面显示暂无翻译） |
| 发音音频 | 0%（无授权音频源；使用浏览器语音合成） |
| 反义词 | 226 词（JMdict antonym） |

### 4.2 英语

| 指标 | 数值 |
| --- | --- |
| 成功导入词条 | **9,536** |
| A1 / A2 / B1 / B2 / C1 / C2 | 1,075 / 1,259 / 2,164 / 2,485 / 926 / 887 |
| 未分级 | 740（ECDICT 高频词，无 CEFR 等级） |
| 词义总数 | 37,188 |
| 多词义词条 | 8,517（89.3%，如 bank 保留 银行/堤/岸 等独立义项） |
| 中文释义覆盖率 | **99.9%**（9,530 条，ECDICT translation） |
| 音标覆盖率 | **94.7%**（9,034 条，ECDICT phonetic，标注为音标转写） |
| 例句覆盖率 | **67.9%**（6,478 条，Open English WordNet 例句） |
| 词形变化覆盖率 | 76.9%（7,337 条，ECDICT exchange） |
| 同义词覆盖率 | 76.7%（7,311 条，按 WordNet 词义分组） |
| 反义词 | 0（Open English WordNet 2025 JSON 未导出 antonym 关系；界面显示暂无数据） |
| 发音音频 | 0%（无授权音频源；使用浏览器语音合成） |

### 4.3 词库分布（数据库 `dictionary_words`）

| 词库 | 词条数 |
| --- | --- |
| JLPT N5 / N4 / N3 / N2 / N1 | 654 / 619 / 1,638 / 1,736 / 3,054 |
| 日语未分级 | 2,000 |
| CEFR A1 / A2 / B1 / B2 / C1 / C2 | 1,075 / 1,259 / 2,164 / 2,485 / 926 / 887 |
| 英语未分级 | 740 |

---

## 5. 前端接入

| 文件 | 变更 |
| --- | --- |
| `index.html` | 在 `store.js` 之前加载 `data/corpus-ja.js`、`data/corpus-en.js` |
| `js/store.js` | 新增 `expandJa/expandEn` 紧凑语料展开；按 ID 与拼写去重；新增 `progOrNull` 只读进度，`dictStats`/`buildQueue` 不再为整本词库创建进度对象 |
| `js/questions.js` | `nearWords` 改为按等级分桶缓存，数万词规模下题型生成不再全量排序 |
| `js/screens-dict.js` | 词表分页（80/页 + 加载更多）、词性筛选、搜索覆盖中英文释义；详情页展示多义项、英文释义、其他读音、词形、例句来源、派生中文提示、WordNet 按词义关联；缺失字段显示暂无数据 |
| `data/dictionaries.js` | 新增 `ja-unrated`、`en-unrated`；各分级词库补充真实来源、授权与版本 |
| `css/wf.css` | 新增 `.dd-def--en`、`.dd-ex__src`、`.pos-filter` 样式 |
| `sw.js` | 缓存版本升至 `tapin-shell-v9`，预缓存两份语料文件 |
| 其他 | `screens-home.js`、`screens-profile.js`、`grade.js` 改用 `progOrNull`，避免为 19,345 个词创建空的进度记录 |

学习业务未改动：Combo、评级（S/S+/SS/SSS/SSS+）、复习、每日计划、错词本、收藏、通知学习继续读取同一套 `progress` 数据，切换语言只切换 `activeLang` 与 `plan.dictId`。

---

## 6. 导入与更新机制

```bash
# 1) 下载/校验所有数据源（已缓存则跳过）
python tools/import/fetch_sources.py

# 2) 解析、清洗、去重、分级、入库、导出前端语料
python tools/import/build_corpus.py
```

- 支持 Release 资产（zip/tgz）、仓库文件、不解压直接读取、SQLite 解析。
- 清洗：剥离 ECDICT 词性前缀与 `[医]` 等标记、合并 JMdict 多读音/多词性/多释义、剔除与人工词重复的条目。
- 分级匹配：日语严格按 Yomitan `jmdict_seq` 匹配，匹配不到进入 `ja-unrated`；英语按 CEFR/Octanove 词表匹配，匹配不到进入 `en-unrated`。未用汉字难度或 AI 推断等级。
- 幂等：两次完整构建输出文件 SHA256 一致；数据库同语言词条数一致。
- 回滚：导入在单事务内完成，异常时 SQLite 事务回滚；前端语料为纯静态文件，可用旧版本替换。
- 用户数据：浏览器 `wordflow.db.v1` 与导入器完全解耦；数据库 `user_word_progress`/`word_review_history` 不被导入流程删除。

---

## 7. 测试结果（实测）

| 测试项 | 结果 |
| --- | --- |
| 应用加载 + 控制台错误 | 通过，`browser_console_messages` 为空 |
| 日语词书计数 | N5 661、未分级 1996（含浏览器中已有的学习/隐藏状态） |
| 英语词书计数 | A1 1,081、C1 936 |
| 词库搜索 | 搜索 `bank` 返回 6 条，详情显示 4 个独立义项：银行 / 堤 / 岸 / 库 |
| 日语学习 | 通过：食べる、飲む 出题，Combo 0→2，释义面板正常 |
| 英语学习 | 通过：avoid、compare 出题，Combo 1→2，+12 EXP，释义“避免，回避” |
| 刷新后进度 | 通过：English B1 已学 2 保留；切回日本語 N5 已学 2 不受影响 |
| 重复导入（日语/英语） | 通过：`corpus-ja.js` `a47fade4…`、`corpus-en.js` `3cda2e6a…` 两次构建完全一致 |
| 用户表保护 | 通过：测试写入 `user_word_progress`/`word_review_history` 后重建，数据仍在 |
| 性能 | 19,345 词条加载并展开约 213 ms（Node 实测）；词表分页 80/页；题型近似词分桶缓存 |

---

## 8. 已知限制（未伪造数据）

1. **日语中文释义为派生数据**：JMdict 本身没有中文；8,041 条中文由 ECDICT 按英文 gloss 反查生成，个别多义词（如 bank 型同形词）可能偏差，详情页已提示“派生数据”，英文释义始终保留。其余 1,660 条显示英文释义，无中文。
2. **例句中文翻译为 0**：没有可追溯的中文句对；界面显示“暂无中文翻译”。未使用 AI 生成例句。
3. **英语反义词为 0**：Open English WordNet 2025 JSON 未导出 antonym 字段，未用其他来源替代，界面显示“暂无同义词/反义词”。
4. **无发音音频**：未找到授权明确的开放音频集；使用浏览器语音合成，界面标注“浏览器语音合成（暂无音频文件）”。
5. **C1/C2 授权待确认**：Octanove 词表来源仓库未声明 SPDX，商业再分发前需确认 CEFR-J / OLP 条款。
6. **罗马音为机械转写**：由假名按平文式规则生成，不是词典标注，已在词条信息中注明。
7. 原有 54 个日语人工词、54 个英语人工词保留为人工精讲版本，语料中同拼写条目被跳过，因此 N5 计数为 654（CSV 原始 684 行去重后 7,747 个 seq）。

---

## 9. 复现与验证命令

```bash
python tools/import/fetch_sources.py      # 数据源下载与登记
python tools/import/build_corpus.py       # 构建数据库与前端语料
python tools/import/test_idempotent.py    # 幂等 + 用户表保护测试
python tools/import/report_stats.py       # 输出本报告使用的数据库统计
```

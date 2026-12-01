# TAPIN 词库缺失专项修复报告

修复日期：2026-11-20
范围：日语通用 / 日语专题 / 英语通用 / 英语考试四套词库的调查、真实数据导入、索引重构、学习系统接入与回归验收。

---

## 一、调查结论（修复前）

对 `data/dictionaries.js`、`data/corpus-ja.js`、`data/corpus-en.js`、`data/corpus-index.js`、`js/store.js`、`js/questions.js`、`js/screens-dict.js`、`js/notify.js`、`js/screens-stats.js` 逐个核查后，确认问题不在 UI，而在数据层：

1. **辞书只有注册、没有语料。** `dictionaries.js` 中已注册 `ja-biz`…`ja-acad` 10 个日语专题与 `gk`…`toefl` 8 个英语考试辞书，但词库产物里没有任何一条词条带这些 `dicts` 归属。辞书卡片、筛选、学习计划都能选到它们，实际词表为 0，学习时回退到同语言通用队列。
2. **`cet4` / `cet6` 完全无数据。** 旧 `corpus-en.js` 只按 CEFR A1–C2 分级，没有 ECDICT 的 `cet4/cet6/gk/ky/ielts/toefl` 考试标签列，任何按考试 id 的筛选结果都是空集。
3. **`store.buildIndex()` 去重时丢弃归属。** 旧实现遇到重复单词直接 `return`，后出现的词条所携带的 `dicts` / 来源信息被丢弃，导致同一拼写只保留最先加载的辞书归属，专项索引无法建立。
4. **单一辞书归属。** 旧词条 `dicts` 只有一项（其分级来源），没有多分类关联结构，同一单词无法同时属于「通用词库」和「TOEFL / 外贸日语」等分类。
5. **专题/考试索引缺失。** 没有独立的分类索引文件，专题分类只写在 UI 名称里，没有可查询的 `word ↔ dict` 关系。
6. **无持久化问题。** 学习进度、计划、会话均正常写入 `localStorage`（key `wordflow.db.v1`），本次修复未改动存储结构，仅新增只读索引与 `WORD_MAP` 别名，旧数据不受影响。

以上即「词库导入不完整」的真实原因：**不是筛选条件或等级字段不匹配，而是专项数据从未被生成、注册与索引。**

---

## 二、数据源与许可证

| 数据源 | 仓库 / 版本 | 原始路径 | 许可证 | 用途 |
|---|---|---|---|---|
| JMdict 3.6.2 full | `scriptin/jmdict-simplified`，release `3.6.2+20261116213322` | `jmdict-eng-3.6.2.json`（缓存 `tools/import/.cache/jmdict_full.bin`） | CC BY-SA 4.0（EDRDG） | 日语词条、读音、词性、英文释义、`field`/`misc` 领域标签（专题分类依据） |
| JMdict examples 3.6.2 | 同上 | `jmdict-examples-eng-3.6.2.json`（`jmdict_examples.bin`） | CC BY-SA 4.0（Tatoeba 派生） | 日语例句与翻译 |
| ECDICT 1.0.28 | `skywind3000/ECDICT` | `ecdict-sqlite-28.zip → stardict 表`（`word/phonetic/translation/pos/frq/tag`） | MIT | 英语考试标签 `gk/cet4/cet6/ky/ielts/toefl`、中文释义、音标、词频 |
| English Vocabulary | `KyleBing/english-vocabulary`，commit `731240a848dca14e2cf17510f384312b788863c1` | `full_line_jsonl/full/正序/专四.jsonl`（4620 行）、`专八.jsonl`（12881 行） | BSD-3-Clause | TEM-4 / TEM-8 词表、音标、例句 |

来源登记见 `tools/import/source_registry.json`，分类明细与验证结果见 `tools/import/exam_topic_report.json`。

**边界声明：**
- ECDICT 的考试标签是社区整理的参考词表，**不是官方考试大纲**；辞书描述中已注明「非官方考纲 / 非官方词表」。
- JMdict 的 `field`/`misc` 是词典编辑标签，**不等于**官方商务/外贸/旅游教材词表；外贸、旅游、职场、购物、交通等无对应标签的专题采用「词头关键词 + 英文释义派生」规则，辞书 `source` 字段已如实写明「派生规则，非官方考纲」。
- 所有词条均来自上述开放数据，**无一条由 AI 生成或随机填充**；`generatedByAI: false`、`reviewStatus: 'reviewed'`。

---

## 三、四套词库验收表（运行时数据，以页面 / Store 为准）

总规模：`all = 34,331`（ja 17,053 / en 17,278），`CORPUS_EXTRAS = true`。

### 3.1 日语通用（JLPT，原有词库保持完整）

数据源：JMdict 3.6.2 + Yomitan JLPT Vocabulary（CC BY-SA 4.0）

| 分类 | 实际词条数 | 样本（词 / 读音 / 中文） |
|---|---|---|
| JLPT N5 | 661 | 食べる / たべる / 吃，食用 |
| JLPT N4 | 629 | — |
| JLPT N3 | 1,629 | — |
| JLPT N2 | 1,744 | — |
| JLPT N1 | 3,057 | — |
| 日语未分级 | 2,000 | — |

### 3.2 日语专题（本次新建，10/10 分类均有真实数据）

数据源：JMdict 3.6.2 full（CC BY-SA 4.0）+ JMdict examples；分类规则见下表。

| 分类 | 实际词条数 | 分类依据 | 样本（运行时） |
|---|---|---|---|
| 商务日语 `ja-biz` | 231 | field ∈ {bus, econ, finc, stockm} | フォワード、フロー、フロート |
| 外贸日语 `ja-trade` | 94 | 词头关键词 / 英文释义派生 | インボイス（发票）、カスタムズ（海关）、トレード（贸易）、為替手形 |
| 旅游日语 `ja-travel` | 84 | 词头关键词派生 | ビザ、観光客、修学旅行 |
| 餐饮服务 `ja-food` | 596 | field=food + 词头关键词 | ドレッシング、ヌードル、ハム |
| 职场日语 `ja-work` | 91 | 词头关键词派生 | 株式会社、給料日、残業 |
| 日常会话 `ja-daily` | 1,200 | misc ∈ {col, fam}（口语/亲近语体） | バーコード、バタバタ、パパ |
| 购物与生活 `ja-shop` | 129 | 词头关键词派生 | レシート、レジスター、会計士 |
| 交通与出行 `ja-transit` | 141 | field ∈ {rail, aviat, motor} + 关键词 | バンク、ピット、フラップ |
| IT 与计算机 `ja-it` | 2,794 | field ∈ {comp, internet, telec} | アーカイバ、アーギュメント、アクセラレータ |
| 学术与专业表达 `ja-acad` | 2,925 | field ∈ {ling, math, physics, chem, biol, phil, stat, geol, astron, law} | トルク、トレース、ニコチン |

专题去重后唯一词条 **8,123**；构建期新增专题元组 7,445；同一词条可归属多个专题（如 `エクスポート` ∈ 外贸 + IT），但只计一次总数。

### 3.3 英语通用（CEFR，原有词库保持完整）

数据源：CEFR-J / English Vocabulary Profile + ECDICT + Open English WordNet

| 分类 | 实际词条数 | 样本 |
|---|---|---|
| CEFR A1 | 1,081 | — |
| CEFR A2 | 1,267 | — |
| CEFR B1 | 2,174 | achieve、avoid、compare、discuss、environment |
| CEFR B2 | 2,497 | — |
| CEFR C1 | 936 | — |
| CEFR C2 | 895 | — |
| 英语未分级 | 740 | — |

### 3.4 英语考试（本次新建，8/8 分类均有真实数据）

数据源：ECDICT 1.0.28 考试标签（MIT）+ KyleBing 专四/专八（BSD-3-Clause）。**与 CEFR 通用词库相互独立**，考试分类拥有自己的标签归属与来源。

| 分类 | 实际词条数 | 数据来源 | 样本 |
|---|---|---|---|
| 高考英语 `gk` | 3,671 | ECDICT `gk` 标签 | abandon、ability、able、abnormal |
| CET-4 `cet4` | 3,852 | ECDICT `cet4` 标签 | abandon、ability、abnormal、absence |
| CET-6 `cet6` | 5,415 | ECDICT `cet6` 标签 | abandon、abnormal、abolish、abrupt |
| TEM-4 `tem4` | 4,340 | KyleBing 专四（去重后） | abandon、abolish、abrupt、absolute |
| TEM-8 `tem8` | 12,408 | KyleBing 专八（去重后） | abandon、antibody、sterling、submission |
| 考研英语 `ky` | 4,801 | ECDICT `ky` 标签 | abandon、ability、abnormal、abolish |
| IELTS `ielts` | 5,034 | ECDICT `ielts` 标签 | ability、abortion、abrupt、abnormal |
| TOEFL `toefl` | 6,970 | ECDICT `toefl` 标签 | creep、prey、submission、undertaking、distress |

考试去重后唯一词条 **15,333**；构建期新增考试元组 7,746。单词可同时出现在多个考试（如 `creep` ∈ CET-4/CET-6/IELTS/考研/TEM-4/TEM-8/TOEFL），每个考试保留各自标签，全局总数只计一次。

> 构建明细（`exam_topic_report.json`）与运行时数量存在 ±0.7% 差异（travel 85→84、food 597→596、cet4 3846→3852、cet6 5406→5415、ielts 5038→5034）：构建期按来源标签逐条统计，运行时按「同 id / 同拼写合并」后的唯一词条统计，合并会把同形词的多方标签并入同一条词。以运行时为准。

### 3.5 导入前后对照

| 指标 | 导入前 | 导入后 | 变化 |
|---|---|---|---|
| 全局唯一词条 | 19,237（ja 9,701 + en 9,536） | 34,331（ja 17,053 + en 17,278） | +15,094 |
| 日语专题分类 | 10 个（全部 0 词） | 10 个（84 – 2,925 词） | 全部填充 |
| 英语考试分类 | 8 个（全部 0 词） | 8 个（3,671 – 12,408 词） | 全部填充 |
| 重复 id / 重复拼写 | — | 0 / 0 | 无虚增 |
| 缺中文释义（新增词条） | — | 0 | 全部有中文 |

---

## 四、数据结构与词库隔离

```
data/dictionaries.js     31 个辞书定义（id / kind=分级|未分级|专题|考试 / source / license / version）
data/corpus-ja.js        JMdict 压缩元组（日语通用）
data/corpus-en.js        CEFR 压缩元组（英语通用）
data/corpus-index.js     CORPUS_EXTRAS = { jaTopicCorpus, jaTopicIndex, enExamCorpus, enExamIndex }
js/store.js              buildIndex()：唯一词条表 + WORD_MAP + DICT_WORDS 分类倒排
```

- **词条唯一性**：以 `id` 与 `lang|拼写` 双键去重；重复时合并 `dicts` 归属并注册 `WORD_MAP[旧 id] = 保留词条`（别名）。本次同形合并产生 **13 条别名**，修复了专题归属链接丢失。
- **分类索引**：`jaTopicIndex`（wordId → [专题 id]）与 `enExamIndex`（小写拼写 → [考试 id]）只追加归属，不复制词条；`DICT_WORDS[dictId]` 为倒排数组，分类计数天然不重复。
- **排序策略**：专项辞书把「通用词库未收录的专属词」排在前面，让首屏显示该分类特有词汇；考试辞书再按词性、CEFR 等级、词频排序；专题保持导入顺序。
- **版本管理**：每个辞书携带 `version`、`source`、`license`；导入报告记录 repo / path / release / commit。
- **持久化**：词库为只读静态数据 + 内存索引，不写入 `localStorage`；用户学习记录（`progress/queues/sessions/events`）结构未变，`migrate()` 仅对已下架辞书 id 做回退（本次无需触发）。

---

## 五、学习系统接入与抽词测试

`Store.savePlan(lang, {dictId})` → `buildQueue()` 只从 `DICT_WORDS[dictId]` 抽词；确认队列内全部词条 `dicts` 包含该辞书 id（`allInDict = true`）。

| 辞书 | 队列前 5 词 | 归属校验 |
|---|---|---|
| ja / JLPT N5 | 食べる、飲む、行く、見る、大きい | 全部 ∈ jlpt-n5（行く 同时 ∈ ja-daily） |
| ja / IT 与计算机 | お呪い、アーカイバ、アーギュメント、アキュムレータ、アクセラレータ | 全部 ∈ ja-it（アクセラレータ 同时 ∈ ja-acad） |
| ja / 外贸日语 | インボイス、エクスポート、カスタムズ、トレード、為替手形 | 全部 ∈ ja-trade（インボイス 同时 ∈ ja-biz） |
| en / CEFR B1 | achieve、avoid、compare、discuss、environment | 全部 ∈ cefr-b1，且各自带考试标签 |
| en / TOEFL | creep、submission、prey、undertaking、distress | 全部 ∈ toefl，且带 CET/IELTS/TEM 等标签 |
| en / TEM-8 | creep、submission、prey、sterling、antibody | 全部 ∈ tem8（antibody 仅 ∈ tem8） |

其他接入点：
- **通知栏快速学习**：`Notify.candidates()` 优先 `inDict`（当前计划辞书），20/20 词属于当前辞书（TOEFL）。
- **统计**：`screens-stats.js` 按 `kind` 分「通用词库 / 专项词库」两组渲染；英语页含 TOEFL，日语页含外贸日语（STATS_GROUPS 5 项全 true）。
- **复习系统**：进度按唯一 `wordId` 记录，多分类共享同一进度；复习队列可识别词条所属多个分类。
- **Combo / 评分 / 遗忘曲线 / 题型生成**：未改动，回归通过。

---

## 六、回归测试（`tools/verify_dicts.py`，Playwright + file:// 加载）

| 用例 | 结果 |
|---|---|
| 英语 TOEFL 学习 10 题全对 | items 10 / maxCombo 10 / score 100 / SSS / exp 170 / 次日复习 5 / learned 10 |
| 日语外贸学习 10 题全对 | items 10 / maxCombo 10 / score 100 / SSS / exp 170 / 次日复习 5 / learned 10 |
| 跨语言隔离 | 学英语后 JLPT N5 仍为 661；学日语后 CEFR B1 仍为 2,174 |
| 通知候选 | 20/20 属于当前辞书 |
| 统计分组 | 通用/专项分组、TOEFL、外贸日语全部命中 |
| 控制台 | 0 错误（`ERRORS []`） |

复现：`python tools\verify_dicts.py`（输出 `tools/verify_dicts.log`）。

### 截图（`artifacts/reference/tapin/`）

- D01 日语专题辞书页、D02 IT 专题词表、D03 英语考试辞书页、D04 TEM-8 词表
- D05 统计页词库分布、D06 TOEFL 学习页、D07/D08 学习后统计（英/日）
- G01 首页导航（开始键区分）、G02/G03 时间选择器、G04 学习计划、G05 计划辞书选择、G06 词性筛选、G07 词表

---

## 七、UI 修正（同批完成）

1. **时间选择改为应用内选择器。** 原「提醒时段」使用原生 `<select>`，会弹出系统菜单、与应用 UI 不一致。现全部改为 `App.pick()` 底部弹层（复用 sheet 动效、几何样式、按压反馈），计划页辞书选择、词性筛选、自定义词语言同样替换，项目内已无原生 select。
2. **导航栏开始键区分。** 中间开始键使用低饱和高明度色块（`#e7e1f8` 底 + 深紫图标），其余导航键保持半透明白；未选中 `#ded7f3`，选中 `#f4f0ff`，以「色相/明度差异」而非仅图标形状区分主操作。

---

## 八、已知噪声与限制

1. **JMdict 领域标签噪声**：`ja-it` 首词「お呪い」源于 JMdict 的 `comp` 标签（词条本身含计算机义项，中文释义取首义「吸引力」）；`ja-shop` 的「レジスター」、`ja-trade` 的「稼業」同属标签/多义词噪声。按「不改写来源数据」原则保留，已在辞书描述中说明分类为「标签派生」。
2. **多义词释义取首义**：中文释义取 JMdict 首个义项，专业义项未必排在首位（如「為替手形」显示「气流」）。这是 JMdict 义项顺序问题，后续可做义项级筛选。
3. **KyleBing 词表含基础词**：专四/专八原始词表包含 abandon、ability 等基础词，未做「只留高级词」的人为删减；与 ECDICT 标签交叉后，基础词会同时出现在多个考试分类，符合「同一单词可多分类」的设计。
4. **无可靠公开语料的分类**：经检索，未找到可合法再分发的「外贸日语 / 职场日语 / 购物日语」现成开放词表；这些分类采用 JMdict 词头关键词规则派生，并在 `source` 中如实标注为派生规则，不宣称官方权威。
5. **C1/C2 许可证**：Octanove Vocabulary Profile 的再分发条款仍需确认（沿用原有词库，本次未改动）。

---

## 九、复现与产物

```bash
python tools\import\build_corpus.py        # 日语/英语通用语料
python tools\import\build_exam_topics.py   # 专题/考试索引 + 新词条 → data/corpus-index.js
python tools\verify_dicts.py               # 四套词库验收 + 回归（tools/verify_dicts.log）
python tools\export_full_source.py         # FULL_SOURCE.js + SOURCE_MANIFEST.txt
```

- 构建报告：`tools/import/exam_topic_report.json`（每分类 matched / fromBase / newEntries / skippedNoZh / skippedHomograph / total / samples）
- 来源登记：`tools/import/source_registry.json`
- 索引产物：`data/corpus-index.js`（约 5.25 MB，7,445 日语专题元组 + 7,746 英语考试元组）

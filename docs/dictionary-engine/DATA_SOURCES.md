# TAPIN 辞书引擎｜数据来源与质量说明

- 日期：2026-11-21
- 数据版本：Unihan 18.0.0；词库来自项目 `data/words-*.js` / `corpus-*.js` / `zh-overrides.js`
- 权威原则：来源、许可、审核状态必须随词条保存；检索可召回，展示必须可追溯

---

## 1. 数据分层

| 层 | 内容 | 权威来源 | 存储位置 |
|---|---|---|---|
| 词条基础数据 | 表記、读音、词性、释义、例句、等级、词形 | `data/*.js` | `WF.Store.allWords()` |
| 中文释义覆盖 | 人工补全/合并义项 | `data/zh-overrides.js` | 构建期合并 |
| 汉字关联 | 简繁、中日新旧字体、音训读 | Unihan 18.0.0 | `data/dict-cjk-map.js` |
| 用户导入词条 | 个人/外部词条 | 用户导入 | `localStorage` 导入批次 |
| 学习记录 / SRS | 作答、进度、复习安排 | 学习系统 | `WF.Store`（引擎不写入） |
| AI 生成内容 | 辅助释义、例句 | AI 服务 | 必须带 `generatedByAI` 标记 |

引擎只读取词条基础数据，不修改学习记录；导入词条独立成批，可回滚。

---

## 2. 来源与许可

| sourceId | 词条数 | 来源 | 许可 |
|---|---|---|---|
| `jmdict` | 29,993 | JMdict / EDRDG | CC BY-SA 4.0 |
| `cefr-ecdict-ewn` | 17,224 | CEFR-J / ECDICT / WordNet | CEFR-J 许可 / MIT / WordNet License |
| `jmdict-derived-manual` | 54 | 项目人工整理 | 项目自有 |
| `cefr-cet-manual` | 54 | 项目人工整理 | 项目自有 |

合计 47,325 条原始词条。引擎按 `lang|headwordKey|readingKey` 去重后为 **47,324 条**（ja 30,046 / en 17,278），差异 1 条为重复签名，未丢失语义。

> 运行时口径：浏览器 `Store.boot()` 还会把 `data/jlpt-exam.js` 中 91 个新词自动入库（`reviewStatus: auto-imported`），因此辞书实际索引 **47,415 条**（ja 30,137 / en 17,278；reviewed 47,324 + 未审阅 91）。Node 测试装载器不含 `jlpt-exam.js`，两者差异来源明确，非数据丢失。

### 2.1 汉字关联表

- 生成脚本：`tools/dict/gen-cjk-map.py`
- 上游：`https://www.unicode.org/Public/UCD/latest/ucd/Unihan.zip`（Unihan 18.0.0，2026-07-31）
- 使用字段：`kTraditionalVariant`、`kSimplifiedVariant`、`kZVariant`、`kJapaneseOldVariant`、`kJapaneseNewVariant`、`kJapaneseOn`、`kJapaneseKun`
- 产物：`data/dict-cjk-map.js`（245,632 字节），含 `version: "18.0.0"`
- 组大小上限 6，超出不建立等价关系，避免过度合并

生成命令：

```
python tools/dict/gen-cjk-map.py <Unihan 解压目录> data/dict-cjk-map.js
```

`data/dict-cjk-map.js` 由脚本生成，**禁止手工编辑**。

---

## 3. 中文释义政策

优先级：

1. 人工校订（`zh-overrides.js`、人工整理词条）；
2. 构建期参考释义（语料自带中文）；
3. 机器翻译辅助（必须标注）。

规则：

- 中文界面不得用英文释义冒充中文；
- 无中文义项时显示占位（如“暂无中文释义”）；
- `ounce` 等源数据缺失词条标注“（源数据缺失，暂无释义）”；
- 检索可命中英文释义，但详情展示仍以中文优先，英文仅作次要参考。

已知缺口：专题词约 254 条与约 750 个次要义项仍缺中文，属源数据缺口，不以编造补齐。

---

## 4. 词条质量分级

| 等级 | 分值 | 条件 |
|---|---|---|
| `verified` | 3 | `reviewStatus` 为 `verified` / `approved` |
| `reviewed` | 2 | `reviewStatus` 为 `reviewed` |
| `unreviewed` | 1 | 其余正式词条 |
| `ai` | 0 | `generatedByAI === true` |

AI 内容：

- 默认 `ai` 级，不得与人工词条等同；
- 导入时除非显式 `allowReviewedAI`，否则不按 `reviewed` 计入；
- AI 输出必须结构化校验（日语不得拆散助词/固定语法，例句、翻译、词义必须对应）；
- AI 不得编造词典出处、考试真题、教材来源。

---

## 5. 已知数据特征与处理

| 特征 | 数量 | 处理 |
|---|---|---|
| 同形异读（同拼写不同读音） | 270 组 | 按 `entryId` 保留，不合并 |
| 同拼写同读音重复 | 0 | 去重签名拦截 |
| 无中文释义 | 0 | 占位或人工补齐 |
| 日语无读音 | 0 | 校验拦截 |
| 词性标注不统一 | 日文中文标签 / 英文英文标签 | 引擎归一 `posFamily`，展示保留原文 |
| 罗马音字段不统一 | 部分语料、部分生成 | 引擎统一生成 `romajiKey`/`romajiSay` |
| 例句译文不完整 | 部分词条 | `SENT_ZH` 补充；缺失不伪造 |
| 单词条最大义项 | 9 | 全部保留 |

---

## 6. 导入数据规则

| 项目 | 规则 |
|---|---|
| 格式 | JSON / JSONL / CSV / TSV / XML |
| 单次大小 | ≤ 8MB |
| 单次条数 | ≤ 20,000 |
| 必填 | `headword`；`lang` 缺省 `ja` |
| 去重 | 与现有词条、同批次词条均按签名去重 |
| ID | 导入词条统一 `imp-<hash>`，冲突自动加后缀 |
| 来源 | `source` / `license` / `fileName` 随批次记录 |
| 失败 | 无有效词条则 `IMPORT_EMPTY`，不改动现有数据 |
| 回滚 | `rollback(batchId)` 移除该批并重建索引 |
| 持久化 | 批次写入 `localStorage`；写入失败会标记 `persistError` |

SQLite 不在浏览器可直接解析范围，明确拒绝并提示先导出为 JSON/CSV。

---

## 7. 数据安全与边界

- 引擎不在前端持有服务端数据库权限；
- 导入内容不覆盖原词条与学习历史；
- 词条展示来源、许可与审核状态；
- 日志不记录用户隐私数据；
- 外部内容接入必须保留来源与许可记录，未经验证的 AI 抽取内容不得进入正式词库。

---

## 8. 复验方式

```bash
node tools/dict/probe-data.cjs        # 生产词库规模/来源/重复/同形异读
node tools/dict/test-model.cjs        # 模型适配、去重、质量分级
node tools/dict/test-morph.cjs        # 日英词形
node tools/dict/test-match.cjs        # 简繁/中日关联、假名、罗马音与召回
node tools/dict/test-ingest.cjs       # 导入/去重/回滚/限制
```

结果见 [TEST_REPORT.md](TEST_REPORT.md)。

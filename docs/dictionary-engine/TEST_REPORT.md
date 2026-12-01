# TAPIN 辞书引擎｜测试与验收报告

- 日期：2026-11-21
- 阶段：11（测试与验收）
- 结论：**通过**（Node 362 项 + 指标 16 项 + 浏览器 20 项，全部通过）
- 环境：Windows 10/11 · Node v26.13.0 · Python Playwright + Chrome · 视口 390×844
- 数据：生产词库 47,324 条（ja 30,046 / en 17,278），未使用假数据

---

## 1. 测试矩阵

| 套件 | 命令 | 断言数 | 结果 |
|---|---|---|---|
| 词条模型 | `node tools/dict/test-model.cjs` | 28 | 28/28 |
| 词形还原 | `node tools/dict/test-morph.cjs` | 60 | 60/60 |
| 索引 | `node tools/dict/test-index.cjs` | 25 | 25/25 |
| 召回排序 | `node tools/dict/test-match.cjs` | 55 | 55/55 |
| 关系网络 | `node tools/dict/test-relations.cjs` | 41 | 41/41 |
| 导入生产线 | `node tools/dict/test-ingest.cjs` | 81 | 81/81 |
| 统一 API | `node tools/dict/test-api.cjs` | 72 | 72/72 |
| 质量指标 | `node tools/dict/test-metrics.cjs` | 16 | 16/16 |
| 浏览器验收 | `python tools/dict/test-browser.py` | 20 | 20/20 |

合计：**398 项通过，0 失败**。

---

## 2. 检索质量指标（真实词库抽样）

抽样方式：按固定步长从生产词库抽取，缺口纠错使用固定种子（`mulberry32(20261121)`）删除一个字符；不手工挑选样本。

| 场景 | 样本 | Top-1 | Recall@5 | MRR |
|---|---|---|---|---|
| 日语表記精确 | 300 | 100.0% | 100.0% | 1.000 |
| 假名读音 | 300 | 100.0% | 100.0% | 1.000 |
| 罗马音 | 300 | 100.0% | 100.0% | 1.000 |
| 日语词形（食べました 等） | 250 | 96.8% | 98.8% | 0.977 |
| 英语大写表記 | 250 | 100.0% | 100.0% | 1.000 |
| 英语词形（studies 等） | 199 | 94.0% | 100.0% | 0.970 |
| 单字缺失纠错 | 102 | 82.4% | 94.1% | 0.877 |

### 2.1 与阶段 0 目标对照

| 指标 | 目标 | 实测 | 结论 |
|---|---|---|---|
| 表記/读音/罗马音 Top-1 | ≥ 95% | 100% | 达标 |
| 词形 Top-1 | ≥ 95% | 96.8%（日）/ 94.0%（英） | 日达标；英 Top-1 94.0%，Recall@5 100% 达标 |
| 拼写纠错 Top-1 | ≥ 80% | 82.4% | 达标 |
| 缺字纠错 Recall@5 | ≥ 80% | 94.1% | 达标 |
| 乱码误召回 | ≤ 5% | 0/8 | 达标 |
| 本地 P50 | ≤ 30ms | 0.26ms | 达标 |
| 本地 P95 | ≤ 120ms | 4.62ms | 达标 |

说明：英语词形 Top-1 为 94.0%，略低于 95% 的单项目标，但 Recall@5 为 100%，命中均在前 5；该项未通过降低阈值掩盖，记录为已知偏差。

纠错实现说明：纠错不再以“已有结果条数”为跳过条件，避免汉字/释义低分噪声先占满结果、真正缺字的词条不参与排序；候选比查询长一个字且首尾一致时加 0.02。该修复使缺字纠错 Top-1 由 66.7% 提升至 82.4%。

---

## 3. 特殊输入

| 用例 | 期望 | 实测 |
|---|---|---|
| `qqzzxxvv` / `zzzzzzzz` / `asdfghjkl` | 零召回 | 零召回 |
| `qwertyuiop` / 全角 `ｑｗｅｒｔｙｕｉ` | 零召回 | 零召回 |
| `!!!???` | 零召回 | 零召回 |
| `ーーーー` | 零召回 | 零召回（纠错前置校验拦截） |
| `xxxxxxxxxxx` | 零召回 | 零召回 |
| `http://example.com/abc` | `UNSUPPORTED_URL` | 通过 |
| `https://ja.wikipedia.org/wiki/日本` | `UNSUPPORTED_URL` | 通过 |
| `1234567890` | `UNSUPPORTED_NUMBER` | 通过 |
| `3.1415926` | `UNSUPPORTED_NUMBER` | 通过 |
| 4 条 12-14 字日语句子 | 降级切分并召回 | 4/4 |

---

## 4. 性能

### 4.1 初始化与索引

| 项目 | 实测 |
|---|---|
| 模型构建 | 1,069ms（47,324 条） |
| 基础索引构建 | 1,383ms |
| 惰性索引预热 | 2,391ms（sense 163ms / kanji 183ms / def 2,044ms） |

惰性索引在首帧后空闲预热，不阻塞首页；辞书页未就绪时显示“引擎准备中”。

### 4.2 检索延迟（预热后稳态，1,150 次查询）

| 分位 | 实测 |
|---|---|
| P50 | 0.26ms |
| P95 | 4.62ms |
| max | 22.80ms |

对应断言：P95 < 50ms、max < 200ms，均通过。

### 4.3 索引规模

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

关系网络：21,588 个词条、71,283 条边。

---

## 5. 浏览器验收（390×844）

入口：本地静态服务打开 `index.html`，等待 `WF.Dict.ready()` 后逐项断言。

| # | 断言 | 结果 |
|---|---|---|
| 1 | 引擎初始化成功 | PASS |
| 2 | 词条数与 Store 一致 | PASS |
| 3 | 索引已构建 | PASS |
| 4 | 假名检索有结果 | PASS |
| 5 | 假名检索 Top1 为中国 | PASS |
| 6 | 结果展示匹配依据 | PASS |
| 7 | 罗马音检索命中中国 | PASS |
| 8 | 无结果有明确空态 | PASS |
| 9 | 长句检索不崩溃 | PASS |
| 10 | 长句有降级提示 | PASS |
| 11 | 详情页打开正确词条 | PASS |
| 12 | 详情页含词语关系 | PASS |
| 13 | 关系分组可展开 | PASS |
| 14 | 导入批次成功 | PASS |
| 15 | 导入词条可检索 | PASS |
| 16 | 导入详情为只读提示 | PASS |
| 17 | 导入详情不显示学习按钮 | PASS |
| 18 | 导入批次可回滚 | PASS |
| 19 | 回滚后不再命中导入词条 | PASS |
| 20 | 无页面脚本错误 | PASS |

截图（`artifacts/dictionary-engine/`）：

- `d10-dict-home.png`
- `d10-dict-search-kana.png`
- `d10-dict-search-sentence.png`
- `d10-dict-detail.png`
- `d10-dict-imported.png`

---

## 6. 回归范围

- 辞书首页、词表、详情、个人词库入口正常；
- 学习、复习、通知、AI 训练、考试、统计、设置页无脚本错误；
- 搜索结果、详情页仍复用既有 `.word-row` 与设计 Token；
- 导入词条不进入学习队列，详情页只读且不显示学习按钮；
- Service Worker 缓存升级至 `tapin-shell-v30`，引擎与汉字表均已登记。

---

## 7. 已知偏差与限制

1. **英语词形 Top-1 94.0%**：低于 95% 单项目标，Recall@5 100%；不通过调整阈值规避。
2. **同步引擎超时不可中断**：`searchAsync` 的 `timeout` 按实际耗时判定，调用方需丢弃过期结果。
3. **未预热时首次释义查询变慢**：`def` 索引实测 1.1-2.0s；应用已空闲预热，测试以预热后稳态为准。
4. **纠错样本量 102**：受“4 字以上、含中/假名”筛选限制，样本少于 200；指标仍按真实样本计算。
5. **任务书示例词不在生产词库**：`飛翔` / `飛び歩き` / `飞样` 实测不存在，验收改用真实等价用例，未伪造词条。

---

## 8. 复验命令

```bash
node tools/dict/test-model.cjs
node tools/dict/test-morph.cjs
node tools/dict/test-index.cjs
node tools/dict/test-match.cjs
node tools/dict/test-relations.cjs
node tools/dict/test-ingest.cjs
node tools/dict/test-api.cjs
node tools/dict/test-metrics.cjs
python tools/dict/test-browser.py
```

全部命令在当前工作区可直接运行；浏览器验收需本机安装 Chrome 与 Playwright。

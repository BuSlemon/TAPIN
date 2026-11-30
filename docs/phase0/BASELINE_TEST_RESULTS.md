# TAPIN 基线测试结果（阶段 0）

## 1. 诚实边界

- 本阶段为**只读审计**，未重新执行测试命令；以下引用项目内最近一次**真实运行记录**（2026-11-21，有文档与部署佐证），不是本次新跑数据。
- 进入阶段 1 前的回归义务：按下述命令复跑并与本基线对照；任一指标劣化即阻断后续阶段。

## 2. 辞书引擎基线

来源：`docs/dictionary-engine/TEST_REPORT.md`、`docs/development/CHANGELOG.md`。

| 套件 | 数量 | 结果 |
|---|---|---|
| `test-model.cjs` | 28 | PASS |
| `test-morph.cjs` | 60 | PASS |
| `test-index.cjs` | 25 | PASS |
| `test-match.cjs` | 55 | PASS |
| `test-relations.cjs` | 41 | PASS |
| `test-ingest.cjs` | 81 | PASS |
| `test-api.cjs` | 72 | PASS |
| `test-metrics.cjs` | 16 | 16/16 PASS |

关键指标：日语表記 / 假名 / 罗马音 / 英语表記 Top-1 100%；日语词形 Top-1 96.8% / Recall@5 98.8%；英语词形 Top-1 94.0% / Recall@5 100%；缺字纠错 Top-1 82.4% / Recall@5 94.1% / MRR 0.877；乱码与 URL / 数字零误召回；长句 4/4 降级；P50 0.26ms / P95 4.62ms / max 22.80ms。

索引规模：head 47,020 / fold 47,008 / romaji 26,746 / def 105,978 / sense 13,340。

## 3. 浏览器验收基线（Playwright 390×844）

20/20 PASS：辞书检索 / 建议 / 详情 / 关系 / 导入只读展示；学习 / 复习 / 结算主流程；通知转化口径（contacted=3 / converted=1 / accuracy=100%）；计划暂停恢复；导入备份回滚；语法卡 aria 展开；8 页无 `pageerror`、无横向溢出。

## 4. 部署基线

站点 `37kpuw0uik1vsur5l3f`；Deployment `dep_6b0130bebf08a7670a7c0be5`（status 9，100%，65 文件 / 20.58MB，SW `tapin-shell-v30`）；匿名访问 307 跳登录（私有门禁正常）。

## 5. 复验命令（阶段 1 开工前后各执行一次）

```powershell
cd F:\Documents\Trae-CN\temp_20261119_02
node --check js\app.js; node --check js\store.js; node --check sw.js
node tools\dict\test-model.cjs; node tools\dict\test-morph.cjs; node tools\dict\test-index.cjs
node tools\dict\test-match.cjs; node tools\dict\test-relations.cjs
node tools\dict\test-ingest.cjs; node tools\dict\test-api.cjs; node tools\dict\test-metrics.cjs
python tools\dict\test-browser.py
cd app; npm run build; npm run typecheck
```

## 6. 已知偏差（如实记录）

1. 英语词形 Top-1 94.0%（TD-14）。
2. F-807 后台分钟级定时受 Service Worker 平台限制，非缺陷、如实降级。
3. Android 工程从未构建验证（无 SDK 记录）——列入待验证。
4. `FEATURE_REGISTRY` 的 F-108 / F-405 / F-906 状态滞后（TD-07）。

## 7. 阶段 1 复验结果（2026-11-21，新工程 `app/`）

| 项目 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `npm run typecheck` | exit 0（strict，无错误） |
| 单元测试 | `npm run test` | 3/3 PASS（`app/src/shared/api.test.ts`） |
| 生产构建 | `npm run build` | exit 0；JS 194.37kB / gzip 63.85kB，CSS 12.14kB / gzip 2.59kB |
| 旧运行时同步 | `npm run sync:legacy` | 35/35 文件，19.84MB（副本与源文件 SHA256 一致） |

浏览器验收（dev server `localhost:5174`，全新标签页）：

1. 总览页词条总量 **47,415**（日语 30,137 / 英语 17,278；质量 已审阅 47,324 + 未审阅 91），无启动失败；
2. `#/dictionary` 检索“上手”返回 **314** 条，含高/中/低置信与 `reasons` 匹配依据；
3. `#/status` 7 项服务中 **5 项正常**，AI / 云同步如实显示不可用，能力边界与通知权限探针存在；
4. 版本号显示修复复验：总览页版本为 `1.0.0 / v1`，全页无 `[object Object]`、无启动失败。

数值口径核定：审计与引擎文档中的 47,324 为 Node 测试装载器口径（不含 `data/jlpt-exam.js`）；浏览器运行时为 47,415 = reviewed 47,324 + JLPT 自动入库 91。已同步修正 `CURRENT_ARCHITECTURE.md` §5、`ADR-0001`、`DATA_SOURCES.md`。

阶段 1 未覆盖（阶段 2 已补复习闭环）：`app/` 当时尚未迁移学习/复习等页面，无 E2E 套件；旧应用未改动，仍按 §2-§4 基线运行。

## 8. 阶段 2 复验结果（2026-11-21，Dexie 本地数据层 + 最小复习闭环）

| 项目 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `npx tsc --noEmit -p tsconfig.json` | exit 0（strict，含测试文件） |
| 单元测试 | `npm test`（vitest） | 4 文件 **26/26 PASS** |
| 生产构建 | `npm run build` | exit 0；JS 339.43kB / gzip 110.56kB，CSS 20.36kB / gzip 3.71kB |
| 旧运行时同步 | `npm run sync:legacy` | 通过（构建前置步骤） |

测试覆盖：

1. `db/migration.test.ts`：首次迁移、相同来源幂等、来源变化不覆盖、`force` 覆盖、坏 JSON 不改数据、无旧数据 fallback 只初始化一次；Dexie 备份恢复计数一致、恢复后不再自动迁移、旧导出信封兼容、无效备份不改数据。
2. `domain/review/progress-policy.test.ts`：经验公式（12/8/7/5/3/0）、+18/+10/+4、-8、跳过、hidden、上下限夹紧、mastered 升级、平均用时平滑。
3. `local/review.test.ts`：列表→开始→断点续答→选择/输入作答→自动结算，progress/events/settlements/exp/streak 真实落库；错题与跳过、提前结束仅统计已答题；非法语言错误码。

浏览器验收（`vite preview`，`http://localhost:5175/#/review`，真实点击）：

1. 队列页：到期 0 / 逾期 0 / 新词可用 666 / 已学 0；切到「新词学习」后开始按钮可用，预览 20 条。
2. 答题：第 1/10 题，题型在「单词选释义 / 释义选单词」间分配；答对显示掌握度 `0 → 18`、经验 `+12`、下次复习 `1 天后`，Combo 递增；答错 Combo 归零。
3. 结算：10 题完成后显示评级 D、得分 30.95%、正确 3/10、错误 7、最大连击 1、经验 +37；返回列表变为新词 656 / 已学 10 / 薄弱 10 / 错题 7。
4. 持久化：强制刷新后列表数值不变；总览页显示 `IndexedDB tapin.db · 结构版本 1 · 迁移状态：已迁移`，进度 10 / 会话 1 / 结算 1 / 事件 10，与 IndexedDB 各表实际计数一致。
5. 两页控制台无 error/warning，无 4xx/5xx 请求。

诚实边界：后端、AI、账号、云同步、通知栏学习、成就 / Extra Stage / 听力题型 UI 仍未迁移；AI 与云同步继续显式不可用，不伪装远端成功。

## 9. 阶段 3 复验结果（2026-11-21，领域层单源化 + 冻结契约）

| 项目 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `npx tsc --noEmit -p tsconfig.json` | exit 0（strict，含测试文件；亦随 `npm run build` 执行） |
| 单元测试 | `npx vitest run` | 10 文件 **67/67 PASS** |
| 生产构建 | `npm run build` | exit 0；JS 351.65kB / gzip 115.13kB，CSS 20.36kB / gzip 3.71kB |

测试覆盖（新增 41 项）：

1. `domain/scoring/scoring.test.ts`：13 档边界、提示 0.6、加权取整、EXTRA 资格、分数上下限。
2. `domain/srs/srs.test.ts`：1/2/4/7/14 天阶梯、错题降级与连击延长、`reviewWeight` 五类证据、`dueCount` 排除 new/hidden。
3. `domain/questions/questions.test.ts`：10 题型可用性与 4 选项组装、数据不足返回 null、日语词首挖空、英语词边界、判题归一化、非听力强制轮换。
4. `domain/schedule/schedule.test.ts`：复习排序稳定、缺词条记 0、通知候选高风险→新词→其余并去重。
5. `domain/settle/settle.test.ts`：会话汇总、完成率、经验加成、EXTRA 101 上限。
6. `domain/contracts.test.ts`：`app/contracts/domain-contract.v1.json` 全部冻结向量（阈值 / `gradeFor` / `compute` / EXTRA 资格 / `reviewWeight` / 调度阶梯 / 掌握度与经验 / 结算）。
7. `local/review.test.ts` 改用真实域层题型引擎：从 Dexie 会话读取原始题目作答，旧 `WF.Grade / WF.SRS` 设为调用即抛错，证明适配器已完全脱离旧引擎。

浏览器验收（dev server `http://127.0.0.1:5173/#/review`，真实点击）：

1. 队列页新词可用 666、已学 0，开始 10 题；第 1 题「食べる」正常渲染选项。
2. 跳过显示「已跳过」与正确答案，`下一题` 进入第 2 题「飲む」。
3. 答对显示掌握度 `0 → 18`、Combo 1，无可见错误文本。

诚实边界：Android `Srs.kt` 仍与域层漂移（登记 TD-08）；听力题型 UI、Extra Stage、通知答题、学习计划页仍未迁移（TD-18）。


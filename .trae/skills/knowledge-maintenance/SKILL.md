---
name: knowledge-maintenance
description: TAPIN 项目知识库与技能维护。用于任务结束沉淀决策/缺陷/经验，更新 project-knowledge 或 Skill，判断信息是否过期、是否需要 ADR，或避免重复与冲突时。
---

# 知识维护（knowledge-maintenance）

## 1. 技能职责
- 让长期有效的事实、决策、教训可被后续 Agent 快速复用。
- 防止知识库变成对话记录仓库或过时报告堆。
- 保持 AGENTS.md / PROJECT.md / docs / Skill 之间无重复、无冲突。

## 2. 适用场景
- 任务完成，出现新决策、新缺陷根因、新兼容性事实。
- 发现旧知识过时、与源码不符。
- 需要新增/修改 Skill 或 Hook 规则。
- 用户明确说「记住」「以后都这样」。

## 3. 自动触发条件
- 请求包含：记录、沉淀、知识库、更新文档、决策、经验、教训、规范、Skill。
- Stop Hook 在任务结束时提示检查是否需要沉淀。

## 4. 需要读取的项目资料
1. `PROJECT.md` 第 7 节（优先级）。
2. `project-knowledge/` 现有条目与更新日期。
3. `docs/decisions/`（决策必须先落 ADR）。
4. 相关源码与验证结果（知识必须可验证）。

## 5. 标准工作流程
1. 判断信息类型：用户决策 / 技术事实 / 缺陷根因 / Agent 建议 / 临时要求。
2. 用户决策 → 先写 ADR，再同步 PROJECT.md 与 `confirmed-decisions.md`。
3. 技术事实 → 写入 `architecture/` 或 `development/compatibility.md`，附源码路径与日期。
4. 缺陷 → 写入 `bugs/resolved-issues.md`（根因、修复、回归范围）。
5. 临时要求 → 不写入长期知识库。
6. 检查重复与冲突；冲突时修正旧条目并标注替代关系。
7. 若 Skill 需要调整，只改「怎么做」，不复制产品规则。

## 6. 具体操作方法
- 每条知识包含：日期、来源（用户确认/源码验证/测试结果）、适用范围、失效条件。
- 过时信息标记 `[已过时 日期]` 并指向新条目，不直接删除历史。
- 决策文件命名遵循 `ADR-000N-*.md`；已确认决策不得被 Agent 擅自改写。
- Skill 修改遵循最小必要：能放进知识库的事实不要写进 Skill。
- Hook 规则调整需同步 `.trae/hooks/README.md` 与验证脚本。

## 7. 禁止行为
- 禁止把 Agent 自己的建议写成用户已确认决策。
- 禁止把临时任务要求永久化。
- 禁止无源码/测试依据记录「已实现」。
- 禁止在多个文件重复定义同一规则。
- 禁止未确认就修改用户已确定的核心决策。

## 8. 与其他 Skill 的协作
- 事实来源：`project-understanding`；影响：`change-impact-analysis`。
- 验证依据：`quality-verification`；缺陷：`debugging-regression`。

## 9. 检查清单
- [ ] 信息类型已分类
- [ ] 有日期、来源、适用范围
- [ ] 决策已先落 ADR
- [ ] 无重复/冲突定义
- [ ] 过时条目已标记
- [ ] Skill 只含执行方法

## 10. 完成验收标准
- 新条目可被后续 Agent 直接执行或判断。
- 与源码、ADR、PROJECT.md 无矛盾。
- 知识库结构保持 `architecture/ decisions/ bugs/ development/ changelog/`。

## 11. 参考资料
- `project-knowledge/README.md`
- `docs/decisions/`

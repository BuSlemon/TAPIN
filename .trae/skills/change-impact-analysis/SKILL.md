---
name: change-impact-analysis
description: 修改影响范围与全局一致性分析。用于重构、跨模块改动、公共组件/路由/样式/契约/数据层变更、通知或答题流程调整，以及需要按 00.3 排查同类页面并制定回归方案时。
---

# 修改影响分析（change-impact-analysis）

## 1. 技能职责
- 在动手前界定「改动边界 + 受影响面 + 同类实现 + 回归范围」。
- 把局部问题提炼为全局原则，执行 AGENTS.md 00.3。
- 对高风险改动强制先出方案，避免悄悄破坏既有功能。

## 2. 适用场景
- 修改公共组件、`ds.css`、`tapin-tokens.css`、路由、`ServicesProvider`。
- 修改 `packages/core`、`packages/contracts`、Dexie/Room schema。
- 修改通知、答题、复习、结算等跨页面流程。
- 修复一个页面 Bug，需要确认其他页面是否同病。

## 3. 自动触发条件
- 请求包含：重构、跨模块、公共组件、全站、统一、契约、迁移、影响、回归、同类、所有页面。
- PreToolUse Hook 检测到受保护路径时也会提示本技能。

## 4. 需要读取的项目资料
1. `AGENTS.md` 00.3。
2. `PROJECT.md` 第 3、4、5 节。
3. `project-knowledge/architecture/module-relations.md`。
4. `project-knowledge/decisions/confirmed-decisions.md`。
5. 本技能 `references/impact-matrix.md`。
6. 目标文件及其所有调用方（`Grep` 导入路径/组件名/服务名）。

## 5. 标准工作流程（固定顺序）
1. **全站盘点**：按提炼后的原则搜索同类实现，而非只搜问题名称。
2. **问题归类**：区分公共根因、页面特例、数据问题、平台差异。
3. **影响分析**：列出直接调用方、间接依赖页、跨端影响、数据影响。
4. **方案制定**：先公共实现，后特殊页面；给出回滚方式。
5. **风险分级**：低（局部样式/文案）/ 中（单模块行为）/ 高（契约、数据、平台、全站）。
6. **实施与回归**：按 `quality-verification` 执行分层验证。
7. **汇报**：已修复并验证 / 已改未验证 / 未修复 / 不适用。

## 6. 具体操作方法
- 调用方检索：`Grep "component-name|service-name|route-path"`，覆盖 `apps/web/src`、`packages`、`apps/android`。
- 路由影响：对照 `apps/web/src/app/App.tsx`，确认返回/跳转/深链是否变化。
- 契约影响：对照 `packages/contracts/README.md` 的「只增不改」规则。
- 数据影响：检查 Dexie schema、Room migration、Outbox 事件；禁止覆盖历史学习记录。
- 平台影响：同一功能在 Web 与 Android 是否走不同实现；通知/后台任务必须双端核对。
- 公共样式影响：`ds.css` 变更必须抽查所有使用该类的页面与弹层。

### 高风险信号（必须停下来出方案）
- 修改评分/SRS/评级、契约字段、事件语义、主键。
- 修改通知调度、精确闹钟、后台恢复。
- 修改全局 Token、底部导航、答题组件、结算流程。
- 删除文件、改路由语义、改数据结构。

## 7. 禁止行为
- 禁止只修用户直接指出的位置就宣称全站修复。
- 禁止用隐藏元素、关闭动画、强制跳转掩盖问题。
- 禁止为减少改动量保留明显违反统一规范的旧实现。
- 禁止在未列出影响范围前直接编辑高风险文件。

## 8. 与其他 Skill 的协作
- 架构定位：`project-understanding`。
- UI 统一：`frontend-design-system`；实现：`react-feature-development`。
- 平台：`android-platform`；验证：`quality-verification`；根因：`debugging-regression`。

## 9. 检查清单
- [ ] 已提炼全局原则并检索全部同类实现
- [ ] 已列出调用方与受影响路由/页面/弹层
- [ ] 已确认契约/数据/平台影响
- [ ] 已给出先公共后特殊的实施方案
- [ ] 已定义回归范围与验证命令
- [ ] 已确认回滚方式

## 10. 完成验收标准
- 影响清单可被另一名 Agent 复核，路径与符号真实存在。
- 回归结果覆盖所有同类实现，而非仅原始反馈点。
- 汇报包含问题清单、根因、修改记录、测试结果。

## 11. 参考资料
- `references/impact-matrix.md`：路径 → 影响面 → 必查项。
- `docs/decisions/ADR-0004-final-scope-and-priorities.md`

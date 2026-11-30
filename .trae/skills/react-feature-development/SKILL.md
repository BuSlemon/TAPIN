---
name: react-feature-development
description: TAPIN Web 功能开发规范。用于新增/修改页面、组件、服务、路由、状态与 Dexie 数据读写，或需要判断代码应放在哪一层、如何复用现有服务与契约时。
---

# React 功能开发（react-feature-development）

## 1. 技能职责
- 保证页面、业务逻辑、数据访问分层清晰。
- 指导复用 `ServicesProvider`、application 契约与 infrastructure 仓储。
- 防止页面直接操作数据库、直接调用平台 API 或重复实现规则。

## 2. 适用场景
- 新增页面或路由、修改现有页面交互。
- 新增服务方法、仓储查询、事件写入。
- 修改学习/复习/统计等业务流程的 Web 侧实现。
- 需要判断是否应使用 `packages/core` 的既有规则。

## 3. 自动触发条件
- 请求包含：页面、组件、功能、React、状态、服务、路由、Dexie、数据、表单、列表、交互逻辑。
- 修改 `apps/web/src/presentation/**`、`application/**`、`infrastructure/local/**` 时提示加载。

## 4. 需要读取的项目资料
1. `PROJECT.md` 第 2、4 节。
2. `apps/web/src/app/App.tsx`（路由）与 `ServicesProvider`。
3. `apps/web/src/application/contracts`（服务端口）。
4. 目标 `infrastructure` 实现（local/native/ai/speech/legacy）。
5. `packages/core` 对应规则与 `packages/contracts` 数据契约。
6. 相关页面规格 `docs/pages/*_SPEC.md` 与现有同类页面。

## 5. 标准工作流程
1. 定位页面 → 路由 → 服务 → 仓储 → core 规则的真实链路。
2. 确认是否已有同类实现；优先复用/扩展，不复制。
3. 页面只做展示与交互编排；业务规则调用 core/服务。
4. 数据写入遵循 DataContract（事件字段、幂等键、Outbox）。
5. 处理异步生命周期：独立 loading/error、取消、过期响应、防重复提交。
6. 补充或更新相关测试；按 `quality-verification` 验证。
7. 对照 `change-impact-analysis` 检查同类页面与共用组件。

## 6. 具体操作方法
- 路由：在 `App.tsx` 注册，保持返回/深链语义；默认兜底到 `/home`。
- 服务获取：通过 `ServicesProvider`/hooks 获取，不在组件内 new 仓储。
- 数据读取：Dexie 查询放在 infrastructure；统计口径与 core 一致。
- 异步：一个任务一套状态，禁止共用单一 loading/error。
- 错误：面向用户给出可恢复提示；日志不得含敏感信息。
- 空/加载/错误/禁用态必须实现。
- 测试：业务规则放 core 测试；页面交互用 Testing Library；关键流程用 Playwright。
- 禁止 `any` 规避类型；公共组件必须定义 Props 类型。

## 7. 禁止行为
- 禁止页面直接操作 Dexie、localStorage 或 Capacitor 原生 API。
- 禁止在 React 组件里另写一套评分/SRS/掌握度规则。
- 禁止复制组件实现相似页面。
- 禁止用假数据/模拟成功冒充功能。
- 禁止改动契约字段或事件语义而不升版、不同步双端测试。
- 禁止把所有状态塞进一个全局 Store。

## 8. 与其他 Skill 的协作
- 影响分析：`change-impact-analysis`；视觉：`frontend-design-system`。
- 平台桥：`android-platform`；规则：`project-understanding` + `packages/core`。
- 验证：`quality-verification`；缺陷：`debugging-regression`。

## 9. 检查清单
- [ ] 分层正确（页面/应用/基础设施/core）
- [ ] 复用既有组件与服务
- [ ] 事件符合 data-contract（幂等、字段、Outbox）
- [ ] 异步隔离与取消/过期处理
- [ ] 四态与错误提示完整
- [ ] 相关测试已补充并通过

## 10. 完成验收标准
- 新功能链路可从 UI 追到数据层且无越层调用。
- 类型检查、相关单测通过；无新增 `any`。
- 同类页面行为一致，无重复业务实现。

## 11. 参考资料
- `apps/web/src/application/contracts`
- `packages/contracts/README.md`
- `docs/pages/`

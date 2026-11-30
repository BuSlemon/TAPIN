---
name: quality-verification
description: TAPIN 变更验证与回归规范。用于完成任务前运行类型检查、单元测试、构建、Android 构建，判断验证层级，或需要输出真实验收证据与未验证项时。
---

# 质量验证（quality-verification）

## 1. 技能职责
- 用真实命令与结果证明改动可用，而不是口头宣称。
- 按改动风险选择最小但充分的验证组合。
- 明确区分「已验证 / 未验证 / 无法验证」。

## 2. 适用场景
- 任何代码、配置、契约、Android 改动完成前后。
- 需要判断跑哪些测试、是否需要全站回归。
- 输出验收结果、测试报告、未完成事项。

## 3. 自动触发条件
- 请求包含：测试、验证、回归、构建、typecheck、vitest、gradle、验收、完成、交付。
- Stop Hook 检测到「有代码改动但未验证」时会阻断并提示本技能。

## 4. 需要读取的项目资料
1. `PROJECT.md` 第 6 节基线命令。
2. `docs/development/REGRESSION_TESTS.md`。
3. `docs/phase0/BASELINE_TEST_RESULTS.md`（历史基线，仅参考）。
4. 本技能 `references/verification-matrix.md`。
5. 本次改动清单（Pre/PostToolUse 日志或 `git status`）。

## 5. 标准工作流程
1. 汇总改动文件，判定层级（局部/模块/全站/跨端）。
2. 运行对应命令，保存原始输出（不得只看摘要）。
3. 失败时先读首个错误与上下文；修复后重跑，不跳过。
4. 跨模块改动执行全站回归；Android 改动追加 Gradle 与 APK 构建。
5. 对照同类实现做交叉检查（00.3）。
6. 输出：命令、结果、失败原因、未验证项及原因、残余风险。

## 6. 具体操作方法

### Web
```powershell
cd apps/web
npm run typecheck
npx vitest run
npm run build
```

### Core / 全仓
```powershell
npm run typecheck
npm run test -w @tapin/core
```

### Android
```powershell
npm run android:sync
cd apps/android
.\gradlew.bat :app:testDebugUnitTest :app:assembleDebug
```

### 验证纪律
- 不以「文件存在」「构建没报错」替代测试结果。
- 不因测试慢而跳过受影响模块测试。
- 不在失败时关闭测试、放宽断言或隐藏错误。
- 真机项无法执行时，明确标注「未实测」与原因。
- 部署属于独立流程，使用 deployment 技能，不在验证阶段擅自发布。

## 7. 禁止行为
- 禁止用假数据、模拟成功或屏蔽错误通过验收。
- 禁止只跑一个测试就宣称全站通过。
- 禁止修改测试预期来迁就错误实现（除非规则本身经确认变更）。
- 禁止删除失败用例。
- 禁止在未运行任何检查时使用「已验证」措辞。

## 8. 与其他 Skill 的协作
- 影响范围：`change-impact-analysis`；缺陷根因：`debugging-regression`。
- 平台验证：`android-platform`；视觉检查：`frontend-design-system`。
- 结果沉淀：`knowledge-maintenance`。

## 9. 检查清单
- [ ] 改动清单完整
- [ ] 验证层级与风险匹配
- [ ] 命令原始输出已保留
- [ ] 失败已修复并重跑
- [ ] 同类实现已交叉检查
- [ ] 未验证项已如实标注

## 10. 完成验收标准
- 每个结论都有对应命令与输出证据。
- 影响面内测试全部通过，或失败原因已定位并如实报告。
- 最终汇报采用四态标注：已修复并验证 / 已改未验证 / 未修复 / 不适用。

## 11. 参考资料
- `references/verification-matrix.md`
- `docs/development/REGRESSION_TESTS.md`
